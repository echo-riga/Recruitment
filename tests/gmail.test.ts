import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { handleMail, latestText } from "../src/lib/gmail";
import { handleIntake } from "../src/lib/recruitment-intake";
import type { Thread } from "../src/lib/messenger";
import { POST } from "../src/app/api/webhooks/gmail/route";
import {
  authConfigured,
  gmailConfigured,
  matchesSecret,
} from "../src/lib/auth";
process.env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
delete process.env.CLOUDFLARE_API_TOKEN;
delete process.env.CLOUDFLARE_MODEL;

test("Gmail checks its own credentials independently of web login", async () => {
  const env = process.env;
  try {
    process.env = {
      ...env,
      DATABASE_URL: "test",
      SESSION_SECRET: "s".repeat(32),
      GMAIL_WEBHOOK_SECRET: "g".repeat(32),
      ADMIN_PASSWORD: "",
    };
    assert.equal(authConfigured(), false);
    assert.equal(gmailConfigured(), true);
    process.env.GMAIL_WEBHOOK_SECRET = "";
    assert.equal(gmailConfigured(), false);
    process.env.GMAIL_WEBHOOK_SECRET = "g".repeat(32);
    process.env.ADMIN_PASSWORD = "short";
    assert.equal(authConfigured(), false);
    assert.equal(gmailConfigured(), true);
    delete process.env.SESSION_SECRET;
    assert.equal(gmailConfigured(), true);
    // An invalid body stops before any database access.
    const check = async (secret: string) =>
      (
        await POST(
          new Request("https://example.org/api/webhooks/gmail", {
            method: "POST",
            headers: { "X-Gmail-Secret": secret },
            body: "{}",
          }),
        )
      ).status;
    assert.equal(await check("wrong"), 401);
    assert.equal(await check("g".repeat(32)), 400);
    delete process.env.DATABASE_URL;
    assert.equal(await check("g".repeat(32)), 503);
    process.env.DATABASE_URL = "test";
    process.env.ADMIN_PASSWORD = "a".repeat(32);
    assert.equal(gmailConfigured(), true);
    assert.equal(
      matchesSecret("wrong", process.env.GMAIL_WEBHOOK_SECRET),
      false,
    );
    assert.equal(
      matchesSecret("g".repeat(32), process.env.GMAIL_WEBHOOK_SECRET),
      true,
    );
  } finally {
    process.env = env;
  }
});
test("Gmail limits Workers AI to classification and falls back when unavailable", async () => {
  const env = process.env,
    original = globalThis.fetch;
  try {
    process.env = { ...env, CLOUDFLARE_API_TOKEN: "fake" };
    let sent = "";
    globalThis.fetch = async (_, options) => {
      sent = String(options?.body);
      return Response.json({
        choices: [{ message: { content: '{"intent":"advisor"}' } }],
      });
    };
    assert.equal(
      (
        await mail(
          undefined,
          "Hiring financial advisors? ana@example.org 09171234567",
        )
      ).inquiry,
      true,
    );
    assert.match(sent, /redacted/);
    assert.doesNotMatch(sent, /ana@example|09171234567/);
    globalThis.fetch = async () => new Response(null, { status: 429 });
    assert.equal(
      (await mail(undefined, "Hiring financial advisors?")).state.stage,
      "consent",
    );
  } finally {
    process.env = env;
    globalThis.fetch = original;
  }
});
delete process.env.CLOUDFLARE_API_TOKEN;
const mail = (state: Thread | undefined, text: string) =>
  handleMail(state, {
    sender: "ana@example.org",
    thread: "thread",
    mid: "one",
    subject: "",
    text,
  });
test("Gmail ignores greetings without sending them to AI or changing a draft", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    process.env.CLOUDFLARE_API_TOKEN = "fake";
    globalThis.fetch = async () => {
      calls++;
      return Response.json({
        choices: [{ message: { content: '{"intent":"apply"}' } }],
      });
    };
    for (const text of [
      "Hi",
      "Hello!",
      "Kumusta po?",
      "Good morning po",
      "Hi team 👋",
      "Salamat",
      "Hi\n> I want to apply",
    ]) {
      const result = await mail(undefined, text);
      assert.equal(result.reply, undefined);
      assert.equal(result.inquiry, undefined);
      const state: Thread = { stage: "intake", draft: { firstName: "Ana" } };
      assert.deepEqual(await mail(state, text), { state });
    }
    assert.equal(calls, 0);
  } finally {
    delete process.env.CLOUDFLARE_API_TOKEN;
    globalThis.fetch = original;
  }
});
test("Gmail uses model decisions over keywords and falls back on invalid output", async () => {
  const original = globalThis.fetch;
  try {
    process.env.CLOUDFLARE_API_TOKEN = "fake";
    let intent = "ignore";
    let sent = "";
    globalThis.fetch = async (_, options) => {
      sent = String(options?.body);
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ intent }) } }],
      });
    };
    const result = await handleMail(undefined, {
      subject: "Apply",
      text: "How can I apply the discount? ana@example.org\n> old email",
      sender: "ana@example.org",
      thread: "thread",
      mid: "one",
    });
    assert.equal(result.reply, undefined);
    assert.equal(result.inquiry, undefined);
    assert.match(sent, /Subject: Apply/);
    assert.match(sent, /apply the discount/);
    assert.doesNotMatch(sent, /ana@example|old email/);
    assert.equal(
      (await mail(undefined, "How much can I earn?")).inquiry,
      undefined,
    );
    intent = "advisor";
    assert.equal((await mail(undefined, "I want to apply")).inquiry, true);
    intent = "apply";
    assert.equal(
      (await mail(undefined, "Gusto ko pong sumali sa team ninyo")).state.stage,
      "consent",
    );
    intent = "bad";
    assert.equal(
      (await mail(undefined, "I want to apply")).state.stage,
      "consent",
    );
    assert.equal(
      (await mail(undefined, "I want to apply for a loan")).reply,
      undefined,
    );
  } finally {
    delete process.env.CLOUDFLARE_API_TOKEN;
    globalThis.fetch = original;
  }
});
test("Gmail uses the shared model for contextual questions but requires explicit confirmation", async (t) => {
  process.env.CLOUDFLARE_API_TOKEN = "fake";
  t.after(() => {
    delete process.env.CLOUDFLARE_API_TOKEN;
  });
  let meaning: Record<string, unknown> = { intent: "fa_info", language: "tl" };
  let context = "";
  t.mock.method(
    globalThis,
    "fetch",
    async (_: unknown, options?: RequestInit) => {
      context = String(options?.body);
      return Response.json({
        choices: [{ message: { content: JSON.stringify(meaning) } }],
      });
    },
  );
  const role = await mail(undefined, "Pwede bang sumali sa team nyo?");
  assert.match(role.reply!.text, /Ang financial advisor/);
  meaning = { intent: "plans", products: ["PRUShield"] };
  const details = await mail(role.state, "Tell me about the shield plan");
  assert.equal(details.state.selectedPlan, "PRUShield");
  meaning = { intent: "confirm" };
  const unsure = await mail(details.state, "Maybe later");
  assert.match(context, /PRUShield/);
  assert.equal(unsure.inquiry, undefined);
  assert.equal((await mail(unsure.state, "Yes")).inquiry, true);
});
test("Gmail explains the FA role before requesting personal details", async () => {
  for (const text of [
    "How do I become a financial advisor?",
    "What does a financial advisor do?",
    "Paano maging FA?",
  ]) {
    const result = await mail(undefined, text);
    const facebook = await handleIntake(undefined, { text, messenger: true });
    const paragraphs = result.reply!.text.split("\n\n");
    assert.equal(paragraphs.length, 3);
    assert.equal(paragraphs.join(" "), facebook.reply?.text);
    assert.doesNotMatch(result.reply!.text, /Full name/);
    assert.equal(result.inquiry, undefined);
    assert.match(
      (await mail(result.state, "I want to apply")).reply!.text,
      /Full name/,
    );
  }
  const mixed = await mail(undefined, "Can I apply and get a quote?");
  assert.match(mixed.reply!.text, /application or explore/);
  assert.equal(mixed.inquiry, undefined);
});
test("Gmail answers plan questions after handoff and only forwards the confirmed question", async () => {
  const waiting = await mail(undefined, "General inquiry");
  const plans = await mail(waiting.state, "What plans do you offer?");
  assert.match(plans.reply!.text, /PRULifetime Income/);
  assert.equal(plans.inquiry, undefined);
  const prompt = await mail(undefined, "I want a quote");
  assert.match(prompt.reply!.text, /Which plan/);
  const question = "Do u have a plan for PRULifetime Income?";
  const details = await mail(prompt.state, question);
  assert.match(details.reply!.text, /PRULifetime Income\.\n\n[^\n]*5%/);
  assert.equal(details.inquiry, undefined);
  assert.equal((await mail(details.state, "Yes?")).inquiry, undefined);
  const sent = await mail(details.state, "Yes, send it");
  assert.ok(sent.inquiry);
  assert.ok(sent.inquiryMessage?.includes(question));
  assert.equal((await mail(sent.state, "Yes")).inquiry, undefined);
  const declined = await mail(details.state, "No thanks");
  assert.equal(declined.state.clientPlan, undefined);
  assert.equal(declined.inquiry, undefined);
  const price = await mail(details.state, "Magkano po?");
  assert.match(price.reply!.text, /personal quote/);
  assert.equal(
    (await mail(price.state, "Opo")).inquiryMessage,
    "PRULifetime Income - Magkano po?",
  );
});
test("Gmail preserves application data across plan browsing and advisor questions", async () => {
  const partial = await mail({ stage: "consent" }, "Full name: Ana Cruz");
  const plans = await mail(partial.state, "What insurance plans do you offer?");
  assert.match(plans.reply!.text, /PRULifetime Income/);
  assert.equal(plans.state.draft?.firstName, "Ana");
  const resume = await mail(plans.state, "Apply");
  assert.doesNotMatch(resume.reply!.text, /Full name/);
  const help = await mail(resume.state, "How old is your advisor");
  assert.ok(help.inquiry);
  const update = await mail(help.state, "Course: BSIT");
  assert.equal(update.state.draft?.degree, "BSIT");
  assert.equal(update.state.draft?.firstName, "Ana");
  assert.equal((await mail(update.state, "Restart")).state.draft, undefined);
});
test("Gmail queues recruitment questions and waits for an advisor", async () => {
  for (const text of [
    "How much can I earn?",
    "Magkano ang sahod?",
    "What are the requirements?",
    "Talk to an advisor",
  ]) {
    const result = await mail(undefined, text);
    assert.equal(result.state.stage, "menu", text);
    assert.ok(result.state.handoff);
    assert.equal(result.inquiry, true, text);
    assert.match(result.reply!.text, /advisor will review/, text);
  }
});
test("Gmail and Facebook recognize applications and opt-outs alike", async () => {
  for (const text of [
    "Apply",
    "I want to apply.",
    "Become an FA",
    "Are you hiring financial advisors?",
    "STOP",
  ]) {
    const fb = await handleIntake(undefined, { text, messenger: true });
    const gmail = await mail(undefined, text);
    assert.equal(gmail.state.stage, fb.state.stage, text);
    assert.equal(gmail.inquiry, fb.inquiry, text);
    if (fb.state.stage === "consent") {
      assert.match(gmail.reply!.text, /Full name/);
      assert.doesNotMatch(gmail.reply!.text, /• Email/);
    } else assert.equal(gmail.reply?.text, fb.reply?.text, text);
  }
});
test("Gmail reads short subjects, ignores unrelated mail and protects opt-outs", async () => {
  const open = (subject: string, text = "") =>
    handleMail(undefined, {
      sender: "ana@example.org",
      thread: "thread",
      mid: "one",
      subject,
      text,
    });
  for (const [subject, text] of [
    ["Apply", "Hi"],
    ["", "Paano po mag-apply?"],
    ["I want to apply", ""],
  ])
    assert.equal((await open(subject, text)).state.stage, "consent");
  for (const subject of [
    "Salary inquiry",
    "General inquiry",
    "How much can I earn?",
    "My policy",
  ])
    assert.equal((await open(subject, "Hi")).inquiry, true);
  for (const [subject, text] of [
    ["OTP", "Apply"],
    ["Automatic reply", "Hi"],
    ["", "Lunch tomorrow?"],
    ["", ""],
    ["Apply", "No thanks"],
    ["Stop", "Hi"],
    ["Lunch tomorrow?", "Hello"],
    ["", "Any plans for the weekend?"],
    ["Hello", ""],
    ["Re: Hello", "Hi"],
    ["Apply", "I need a loan"],
    ["", "Interested"],
    ["", "Menu"],
  ]) {
    const ignored = await open(subject, text);
    assert.equal(ignored.reply, undefined);
    assert.equal(ignored.inquiry, undefined);
  }
  const question = await mail(undefined, "How much can I earn?");
  const followUp = await mail(question.state, "Is it part-time?");
  assert.ok(followUp.inquiry);
  assert.equal(followUp.reply, undefined);
  const stopped = await mail(followUp.state, "Stop");
  assert.equal((await mail(stopped.state, "Hi")).reply, undefined);
  assert.equal((await mail(stopped.state, "Apply")).state.stage, "consent");
});
test("Gmail only shows submitted details in the matching completed conversation", async () => {
  const result = await mail(
    { stage: "consent" },
    "Full name: Ana Cruz\nBirth date: 12 January 1995\nCity of residence: Pasig\nWork location: Makati\nCourse: BSIT\nMobile number: 09171234567",
  );
  const candidate = result.candidate!;
  const request = {
    sender: "ana@example.org",
    thread: "thread",
    mid: "two",
    subject: "Re: Apply",
    text: "Review my details.\n> old reply",
  };
  const review = await handleMail(result.state, request, async () => ({
    candidate,
    cv: "test.pdf",
  }));
  assert.match(review.reply!.text, /Ana Cruz[\s\S]*CV attached/);
  assert.equal(review.candidate, undefined);
  for (const record of [
    undefined,
    { candidate: { ...candidate, email: "other@example.org" }, cv: null },
  ]) {
    const blocked = await handleMail(result.state, request, async () => record);
    assert.equal(blocked.manual, true);
    assert.equal(blocked.reply, undefined);
  }
  await handleMail(undefined, request, async () =>
    assert.fail("No lookup across threads"),
  );
  assert.equal((await mail(result.state, "Restart")).state.stage, "consent");
});
test("Gmail sends one form, saves partial details, and completes without confirmation", async () => {
  const plain = await mail(
    undefined,
    "Hi, how do I apply to become a financial advisor?",
  );
  assert.equal(plain.state.stage, "consent");
  const first = await mail(
    undefined,
    "Hiring pa po ba kayo ng financial advisors? Interested ako maging FA.",
  );
  assert.equal(first.state.stage, "consent");
  assert.match(first.reply!.text, /Full name[\s\S]*Mobile number/);
  assert.doesNotMatch(first.reply!.text, /Contact email|MM\/DD|Reply HUMAN/);
  assert.match(first.reply!.text, /By sending your details/);
  assert.doesNotMatch(first.reply!.text, /Workers AI|Reply YES/i);
  const acknowledgment = await mail(
    first.state,
    "Yes\n\nOn Friday, RDFS wrote:\n> old reply",
  );
  assert.equal(acknowledgment.state.consentAt, undefined);
  assert.match(acknowledgment.reply!.text, /Full name/);
  const complete = await mail(
    first.state,
    "Full name: Ana Cruz\nBirth date: 12 January 1995\nCity of residence: Pasig\nWork location: Makati\nCourse: BSIT\nMobile number: 09171234567",
  );
  assert.equal(complete.state.stage, "complete");
  assert.ok(complete.state.consentAt);
  assert.equal(complete.candidate?.firstName, "Ana");
  assert.match(complete.reply!.text, /Here's what we received:[\s\S]*Ana Cruz/);
  assert.doesNotMatch(complete.reply!.text, /confirm|reply.*yes/i);
  const partial = await mail(
    first.state,
    "Full name: Ana Cruz\nBirth date: 1995-01-12\nCity of residence: Pasig",
  );
  assert.ok(partial.state.consentAt);
  assert.equal(partial.state.draft?.email, "ana@example.org");
  assert.match(
    partial.reply!.text,
    /Work location[\s\S]*Course[\s\S]*Mobile number/,
  );
  assert.doesNotMatch(partial.reply!.text, /Full name|Birth date/);
  const corrected = await mail(partial.state, "City of residence: Cebu");
  assert.equal(corrected.state.draft?.residence, "Cebu");
  const ready = await mail(
    corrected.state,
    "Work location: Makati\nCourse: BSIT\nMobile number: 09171234567",
  );
  assert.equal(ready.state.stage, "complete");
  assert.equal(ready.candidate?.residence, "Cebu");
  assert.equal(ready.candidate?.email, "ana@example.org");
  assert.equal(ready.candidate?.employment, "Makati");
  assert.equal((await mail(ready.state, "confirm")).candidate, undefined);
});
test("Messenger submits a complete form with a CV in the same message", async () => {
  const result = await handleIntake(
    { stage: "consent" },
    {
      messenger: true,
      cvLimit: 5,
      text: "Full name: Ana Cruz\nBirth date: 12 Jan 1995\nCity of residence: Pasig\nWork location: Makati\nCourse: BSIT\nMobile number: 09171234567\nEmail: ana@example.org",
      uploadCv: async () => ({ path: "resumes/test.pdf", details: {} }),
    },
  );
  assert.equal(result.candidate?.email, "ana@example.org");
  assert.equal(result.state.stage, "complete");
  assert.equal(result.cvPath, "resumes/test.pdf");
  assert.match(result.reply!.text, /CV attached/);
  assert.doesNotMatch(result.reply!.text, /confirm|reply.*yes/i);
});
test("unrelated mail, quoted text, opt-out, human review, no early save", async () => {
  assert.equal(
    (await mail(undefined, "OTP for job application")).reply,
    undefined,
  );
  assert.equal(
    (await mail(undefined, "Talk to an advisor about my policy")).inquiry,
    true,
  );
  assert.equal((await mail(undefined, "Lunch tomorrow?")).reply, undefined);
  assert.equal(latestText("Hi\r\n> CONFIRM"), "Hi");
  assert.equal((await mail({ stage: "intake" }, "STOP")).state.stage, "paused");
  assert.equal((await mail({ stage: "consent" }, "human")).inquiry, true);
  assert.equal(
    (await mail({ stage: "intake" }, "CONFIRM")).candidate,
    undefined,
  );
});
test("shared Facebook form saves partial fields and queues advisor questions", async () => {
  const submit = (state: Thread | undefined, text: string) =>
    handleIntake(state, { messenger: true, text, cvLimit: 5 });
  const greeting = await submit(undefined, "Hi");
  assert.deepEqual(greeting.reply?.options, [
    "How to apply for FA",
    "I want to get a quote",
    "General inquiry",
  ]);
  assert.doesNotMatch(greeting.reply!.text, /Full name/);
  const first = await submit(greeting.state, "Become an FA");
  assert.match(first.reply!.text, /Full name[\s\S]*Email/);
  assert.match(first.reply!.text, /advisor will review your application/);
  const partial = await submit(first.state, "Full name: Ana Cruz");
  assert.equal(partial.state.draft?.lastName, "Cruz");
  assert.ok(partial.state.consentAt);
  assert.doesNotMatch(partial.reply!.text, /Full name/);
  const help = await submit(partial.state, "Can someone explain the exam?");
  assert.equal(help.inquiry, true);
  assert.match(help.reply!.text, /advisor will review/);
  assert.equal(help.state.draft?.firstName, "Ana");
  const followUp = await submit(help.state, "What would it cost?");
  assert.equal(followUp.inquiry, true);
  assert.match(followUp.reply!.text, /passed that along/i);
  const emailHelp = await mail(undefined, "I have a question about my policy.");
  assert.equal(emailHelp.inquiry, true);
  assert.match(emailHelp.reply!.text, /advisor will review/);
});
test("shared intake accepts natural dates and work status while clarifying ambiguous dates", async () => {
  const start: Thread = { stage: "consent" };
  const ambiguous = await mail(
    start,
    "Full name: Ana Cruz\nBirth date: 03/04/1998\nWork location: I'm not working right now",
  );
  assert.equal(ambiguous.state.draft?.employment, "Not working");
  assert.equal(ambiguous.state.draft?.birthDate, undefined);
  assert.match(ambiguous.reply!.text, /spell out the month/);
  assert.doesNotMatch(ambiguous.reply!.text, /Work location/);
  const clarified = await mail(ambiguous.state, "3rd of April 1998");
  assert.equal(clarified.state.draft?.birthDate, "1998-04-03");
  const student = await mail(
    start,
    "Full name: Ana Cruz\n15.01.1998\nI'm still studying",
  );
  assert.equal(student.state.draft?.birthDate, "1998-01-15");
  assert.equal(student.state.draft?.employment, "Student");
});
test("AI can fill missing fields from labeled replies after consent", async () => {
  const original = globalThis.fetch;
  const env = process.env;
  try {
    process.env = { ...env, CLOUDFLARE_API_TOKEN: "fake" };
    globalThis.fetch = async () =>
      Response.json({
        choices: [
          {
            message: {
              content: '{"employment":"Student","birthDate":"1998-04-03"}',
            },
          },
        ],
      });
    const result = await mail(
      { stage: "consent" },
      "Full name: Ana Cruz\nBirth date: 03/04/1998\nI attend university full-time.",
    );
    assert.equal(result.state.draft?.employment, "Student");
    assert.equal(result.state.draft?.birthDate, undefined);
  } finally {
    globalThis.fetch = original;
    process.env = env;
  }
});
test("Apps Script sends once when enabled and skips self and auto responders", () => {
  const logs: string[] = [];
  const props: Record<string, string> = { start: String(Date.now() - 1000) };
  let from = "applicant@example.org",
    mid = "one",
    auto = "",
    enabled = false,
    sends = 0;
  const msg = {
    getId: () => mid,
    isDraft: () => false,
    getDate: () => new Date(),
    isInInbox: () => true,
    getFrom: () => from,
    getHeader: (key: string) => (key === "Auto-Submitted" ? auto : ""),
    getReplyTo: () => from,
    getTo: () => "team@example.org",
    getCc: () => "",
    getAttachments: () => [],
    getSubject: () => "",
    getPlainBody: () => "apply",
    reply: () => sends++,
  };
  const thread = { getMessages: () => [msg], refresh: () => thread };
  const poll = runInNewContext(
    readFileSync("gmail/Code.gs", "utf8") + "\ncallServer=server;poll",
    {
      console: { log: (line: string) => logs.push(line) },
      server: () => ({ enabled, reply: "ok" }),
      LockService: {
        getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }),
      },
      GmailApp: {
        getAliases: () => [],
        getUserLabelByName: () => ({}),
        search: () => [thread],
      },
      Session: {
        getEffectiveUser: () => ({ getEmail: () => "team@example.org" }),
      },
      PropertiesService: {
        getScriptProperties: () => ({
          getProperties: () => ({ ...props }),
          getProperty: (k: string) => props[k] ?? null,
          setProperty: (k: string, v: string) => (props[k] = v),
        }),
      },
    },
  );
  poll();
  assert.equal(sends, 0);
  assert.match(logs.at(-1)!, /"disabled":true/);
  enabled = true;
  poll();
  assert.match(logs.at(-1)!, /"sent":1/);
  poll();
  assert.match(logs.at(-1)!, /"alreadyProcessed":1/);
  assert.equal(sends, 1);
  mid = "two";
  auto = "auto-replied";
  poll();
  assert.equal(sends, 1);
  auto = "";
  from = "team@example.org";
  poll();
  assert.equal(sends, 1);
  from = "applicant@example.org";
  poll();
  poll();
  assert.equal(sends, 2);
});
