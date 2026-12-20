import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { handleMail, classify, latestText } from "../src/lib/gmail";
import { handleIntake } from "../src/lib/recruitment-intake";
import type { Thread } from "../src/lib/messenger";
import { POST } from "../src/app/api/webhooks/gmail/route";
import {
  authConfigured,
  gmailConfigured,
  matchesSecret,
} from "../src/lib/auth";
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
    assert.equal(authConfigured(), true);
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
test("Gmail limits Groq to classification and falls back when unavailable", async () => {
  const env = process.env,
    original = globalThis.fetch;
  try {
    process.env = { ...env, GROQ_API_KEY: "fake" };
    let sent = "";
    globalThis.fetch = async (_, options) => {
      sent = String(options?.body);
      return Response.json({
        choices: [{ message: { content: '{"intent":"review"}' } }],
      });
    };
    assert.equal(
      await classify("Hiring financial advisors? ana@example.org 09171234567"),
      "review",
    );
    assert.match(sent, /redacted/);
    assert.doesNotMatch(sent, /ana@example|09171234567/);
    globalThis.fetch = async () => new Response(null, { status: 429 });
    assert.equal(await classify("Hiring financial advisors?"), "apply");
  } finally {
    process.env = env;
    globalThis.fetch = original;
  }
});
delete process.env.GROQ_API_KEY;
const mail = (state: Thread | undefined, text: string) =>
  handleMail(state, {
    sender: "ana@example.org",
    thread: "thread",
    mid: "one",
    subject: "",
    text,
  });
test("Gmail consent, one form, grouped follow-up, corrections, explicit save", async () => {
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
  assert.match(first.reply!.text, /Full name:[\s\S]*Mobile number:/);
  assert.match(first.reply!.text, /Contact email: ana@example.org/);
  assert.match(first.reply!.text, /By replying with your application details/);
  assert.doesNotMatch(first.reply!.text, /Groq|Reply YES/i);
  const acknowledgment = await mail(
    first.state,
    "Yes\n\nOn Friday, RDFS wrote:\n> old reply",
  );
  assert.equal(acknowledgment.state.consentAt, undefined);
  assert.match(acknowledgment.reply!.text, /Full name:/);
  const complete = await mail(
    first.state,
    "Full name: Ana Cruz\nBirth date: 01/12/1995\nCity of residence: Pasig\nWork location: Makati\nCourse: BSIT\nMobile number: 09171234567",
  );
  assert.equal(complete.state.stage, "review");
  assert.ok(complete.state.consentAt);
  assert.equal(complete.candidate, undefined);
  const partial = await mail(
    first.state,
    "Full name: Ana Cruz\nBirth date: 01/12/1995\nCity of residence: Pasig",
  );
  assert.ok(partial.state.consentAt);
  assert.equal(partial.state.draft?.email, "ana@example.org");
  assert.match(partial.reply!.text, /Work location:\nCourse:\nMobile number:/);
  assert.doesNotMatch(partial.reply!.text, /Full name:|Birth date:/);
  const ready = await mail(
    partial.state,
    "Work location: Makati\nCourse: BSIT\nMobile number: 09171234567",
  );
  assert.equal(ready.state.stage, "review");
  assert.equal(ready.candidate, undefined);
  const corrected = await mail(ready.state, "City of residence: Cebu");
  assert.equal(corrected.state.draft?.residence, "Cebu");
  const result = await mail(corrected.state, "CONFIRM\n> quoted");
  assert.equal(result.candidate?.firstName, "Ana");
  assert.equal(result.candidate?.email, "ana@example.org");
  assert.equal(result.candidate?.employment, "Makati");
  assert.equal((await mail(result.state, "confirm")).candidate, undefined);
});
test("unrelated mail, quoted text, opt-out, human review, no early save", async () => {
  assert.equal(await classify("OTP for job application"), "ignore");
  assert.equal(await classify("Talk to an advisor about my policy"), "review");
  assert.equal(await classify("Lunch tomorrow?"), "ignore");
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
  const first = await submit(undefined, "Hi");
  assert.match(first.reply!.text, /Full name:[\s\S]*Email:/);
  assert.match(first.reply!.text, /advisor can review your application/);
  const partial = await submit(first.state, "Full name: Ana Cruz");
  assert.equal(partial.state.draft?.lastName, "Cruz");
  assert.ok(partial.state.consentAt);
  assert.doesNotMatch(partial.reply!.text, /Full name:/);
  const help = await submit(partial.state, "Can someone explain the exam?");
  assert.equal(help.inquiry, true);
  assert.match(help.reply!.text, /advisor will review/);
  assert.equal(help.state.draft?.firstName, "Ana");
  const followUp = await submit(help.state, "What would it cost?");
  assert.equal(followUp.inquiry, true);
  assert.equal(followUp.reply, undefined);
  const emailHelp = await mail(undefined, "I have a question about my policy.");
  assert.equal(emailHelp.inquiry, true);
  assert.match(emailHelp.reply!.text, /advisor will review/);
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
