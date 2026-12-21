import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { handleIntake } from "../src/lib/recruitment-intake";
import type { Thread } from "../src/lib/messenger";
import { planNames } from "../src/lib/insurance-plans";
process.env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
delete process.env.CLOUDFLARE_API_TOKEN;
delete process.env.CLOUDFLARE_MODEL;

const chat = (text: string, state?: Thread) =>
  handleIntake(state, { messenger: true, text });
function mockRouting(t: TestContext, answers: unknown[]) {
  const old = process.env.CLOUDFLARE_API_TOKEN;
  process.env.CLOUDFLARE_API_TOKEN = "test";
  t.after(() => {
    if (old === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = old;
  });
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (_: string, init: RequestInit) => {
    const input = JSON.parse(String(init.body)).messages[1].content;
    // Extraction runs separately after consent. Record only routing requests.
    if ("asked" in JSON.parse(input))
      return Response.json({ choices: [{ message: { content: "{}" } }] });
    requests.push(input);
    const answer = answers.shift();
    if (answer === undefined) throw Error("offline");
    return Response.json({
      choices: [{ message: { content: JSON.stringify(answer) } }],
    });
  });
  return requests;
}
test("routes paraphrases and mixed requests without an application save", async (t) => {
  const requests = mockRouting(t, [
    { intent: "mixed", language: "tl" },
    { intent: "apply" },
    { intent: "clarify" },
    { intent: "advisor" },
  ]);
  const mixed = await chat("Pwede kumita dito at kumuha ng proteksyon?");
  assert.deepEqual(mixed.reply?.options, ["How to apply for FA", "View plans"]);
  const apply = await chat("Yung una muna", mixed.state);
  assert.equal(apply.state.stage, "consent");
  assert.equal(apply.candidate, undefined);
  assert.match(requests[1], /unahin/);
  const uncertain = await chat("may ganun po?");
  assert.equal(uncertain.reply?.options?.length, 3);
  assert.equal(uncertain.inquiry, undefined);
  assert.ok((await chat("Paki-connect po sa totoong tao")).inquiry);
});
test("keeps choice context, redacts inputs and requires local confirmation", async (t) => {
  const calls = mockRouting(t, [
    { intent: "plans", products: ["PRUHealth FamLove"], language: "tl" },
    { intent: "quote" },
    { intent: "confirm" },
  ]);
  const browse = await chat("Health", { stage: "client" });
  const info = await chat(
    "yung pangalawa po sa 09171234567 ana@example.org",
    browse.state,
  );
  assert.match(calls[0], /FamLove/);
  assert.doesNotMatch(calls[0], /09171234567|ana@example/);
  assert.match(info.reply!.text, /Oo, meron kaming PRUHealth FamLove/);
  const quote = await chat("hm nmn un", info.state);
  assert.match(quote.reply!.text, /personal quote/);
  assert.doesNotMatch(calls[1], /09171234567|ana@example/);
  const check = await chat("is that final?", quote.state);
  assert.equal(check.inquiry, undefined);
  const sent = await chat("Opo", check.state);
  assert.equal(sent.inquiryMessage, "PRUHealth FamLove - hm nmn un");
  assert.equal(calls.length, 3);
  assert.ok(sent.inquiry);
});
test("model cannot inject replies or unknown products and failure falls back locally", async (t) => {
  mockRouting(t, [
    { intent: "plans", products: ["MadeUp"] },
    { intent: "advisor", reply: "approved!" },
  ]);
  assert.match(
    (await chat("Do you offer PRUShield?")).reply!.text,
    /PRUShield/,
  );
  assert.equal((await chat("Hiring po ba kayo?")).state.stage, "consent");
  assert.equal(
    (await chat("Paano sumali sa team niyo?")).state.stage,
    "consent",
  );
  assert.ok((await chat("I need to file a claim")).inquiry);
  assert.match(
    (await chat("Are you open today?")).reply!.text,
    /pass your question/,
  );
});
test("all model-selected products use catalog details and preserve questions", async (t) => {
  mockRouting(
    t,
    planNames.map((name) => ({ intent: "plans", products: [name] })),
  );
  for (const name of planNames) {
    const answer = await chat("can u explain dis one?");
    assert.equal(answer.state.selectedPlan, name);
    assert.ok(answer.reply?.text.includes(name));
    assert.ok(answer.state.clientPlan?.includes("can u explain dis one?"));
    assert.ok(!answer.inquiry);
  }
});
test("manual pauses, opt outs, FA forms and handoffs bypass routing", async (t) => {
  const calls = mockRouting(t, []);
  await chat("hello");
  await chat("stop");
  await chat("General inquiry");
  await chat("Apply");
  await chat("Can I speak with a person?");
  await chat("what about that one?", { stage: "paused" });
  await chat("Can I ask a question?", {
    stage: "intake",
    draft: { firstName: "Ana" },
  });
  assert.equal(calls.length, 0);
});

test("advisor questions interrupt the FA form without needing punctuation or Workers AI", async (t) => {
  const calls = mockRouting(t, []);
  const form = await chat("Become an FA");
  const draft: Thread = {
    stage: "intake",
    draft: { firstName: "Ana", lastName: "Cruz" },
    consentAt: "now",
  };
  for (const state of [
    undefined,
    form.state,
    draft,
    { stage: "client", clientPlan: "PRUShield" } as Thread,
  ]) {
    for (const text of [
      "how old is the advisor",
      "How old is the advisor?",
      "Ilang taon na po ang advisor",
      "Hello po, saan ang financial advisor",
    ]) {
      const result = await chat(text, state);
      assert.ok(result.inquiry, text);
      assert.equal(result.inquiryMessage, undefined);
      assert.equal(result.state.handoff, true);
      assert.deepEqual(result.state.draft, state?.draft);
      assert.match(result.reply!.text, /keep asking/i);
      const next = await chat("Thanks", result.state);
      assert.match(next.reply!.text, /welcome/i);
      assert.equal(next.inquiry, undefined);
    }
  }
  assert.ok((await chat("when is the interview", form.state)).inquiry);
  assert.equal(
    (await chat("how old is the advisor", { stage: "paused" })).inquiry,
    undefined,
  );
  assert.equal(calls.length, 0);
});
test("ordinary application answers and FA interest stay on the recruitment path", async () => {
  const form = await chat("Become an FA");
  const next = await chat("Full name: Ana Cruz", form.state);
  assert.equal(next.state.draft?.lastName, "Cruz");
  assert.equal(next.inquiry, undefined);
  assert.equal(
    (await chat("How do I become a financial advisor")).state.stage,
    "menu",
  );
});

test("questions interrupt every FA stage and preserve the CV and draft", async (t) => {
  const requests = mockRouting(t, []);
  for (const stage of [
    "consent",
    "intake",
    "edit",
    "review",
    "complete",
  ] as const) {
    const state: Thread = {
      stage,
      ...(stage === "intake"
        ? {
            draft: { firstName: "Ana", lastName: "Cruz" },
            cvPath: "private.pdf",
            consentAt: "now",
          }
        : {}),
    };
    for (const text of [
      "HOW OLD IS THE ADVISER",
      "Hello po, ilang taon na yung agent",
      "advisor age",
      "tell me about your advisor",
      "office address",
      "application status",
      "exam schedule",
      "What's the interview schedule",
      "kailan po ang exam",
      "san office nyo",
      "may bayad ba",
      "can u help me",
      "pakausap ng tao",
      "I need to file a claim",
      "where is the interview for my application",
      "what time is it?",
      "question: how old is the advisor",
    ]) {
      const out = await chat(text, state);
      assert.ok(out.inquiry, stage + " / " + text);
      assert.equal(out.inquiryMessage, undefined);
      assert.deepEqual(out.state.draft, state.draft);
      assert.equal(out.state.cvPath, state.cvPath);
      assert.ok(!out.candidate);
    }
  }
  assert.equal(requests.length, 0);
});
test("free text during intake can change topic without exposing a saved draft", async (t) => {
  const calls = mockRouting(t, [
    { intent: "advisor" },
    { intent: "plans", products: ["PRUShield"] },
    { intent: "service" },
  ]);
  const state: Thread = {
    stage: "intake",
    draft: { firstName: "Ana", lastName: "Cruz" },
    cvPath: "private.pdf",
    consentAt: "now",
  };
  const out = await chat("curious lang ako sa humahawak ng team", state);
  assert.ok(out.inquiry);
  const plan = await chat("gusto ko rin ng pang hospital", state);
  assert.equal(plan.state.selectedPlan, "PRUShield");
  assert.ok(!plan.inquiry);
  const service = await chat("need more info on what the role pays", state);
  assert.ok(service.inquiry);
  assert.equal(calls.length, 3);
  assert.doesNotMatch(calls.join(""), /Ana|Cruz|private.pdf/);
});
test("menu and plan detours retain progress and apply resumes missing fields", async (t) => {
  mockRouting(t, []);
  const draft: Thread = {
    stage: "intake",
    draft: { firstName: "Ana", lastName: "Cruz" },
    cvPath: "private.pdf",
    consentAt: "now",
  };
  for (const text of [
    "Menu",
    "Do you have PRUShield?",
    "I want to get a quote",
    "What plans are available",
    "Get a quote",
  ]) {
    const detour = await chat(text, draft);
    assert.ok(!detour.inquiry, text);
    assert.deepEqual(detour.state.draft, draft.draft);
    assert.ok(["menu", "client"].includes(detour.state.stage), text);
    const back = await chat("Become an FA", detour.state);
    assert.equal(back.state.stage, "intake");
    assert.equal(back.state.cvPath, draft.cvPath);
    assert.doesNotMatch(back.reply!.text, /Full name/);
    assert.match(back.reply!.text, /Birth date/);
  }
});
test("pending quote cannot consume questions or explicit handoffs as confirmation", async (t) => {
  const calls = mockRouting(t, []);
  const state: Thread = { stage: "client", clientPlan: "PRUShield" };
  for (const text of ["yes?", "Opo?", "confirm?"]) {
    const out = await chat(text, state);
    assert.equal(out.inquiry, undefined);
    assert.equal(out.state.clientPlan, "PRUShield");
  }
  const result = await chat("Please connect me with a human", state);
  assert.ok(result.inquiry);
  assert.equal(result.inquiryMessage, undefined);
  assert.equal(calls.length, 0);
});
test("control messages, real answers and staff pauses never get sent to the classifier", async (t) => {
  const calls = mockRouting(t, []);
  for (const msg of [
    "General inquiry",
    "Talk to an advisor",
    "Apply",
    "Hi",
    "I need help with a claim",
  ]) {
    const out = await chat(msg, { stage: "paused", handoff: false });
    assert.ok(!out.reply && !out.inquiry, msg);
  }
  for (const text of [
    "Full name: Ana Cruz",
    "Birth date: 12 Jan 1995",
    "BA Communication",
    "Work location: Claims Department",
    "Mobile number: 09171234567",
    "Ana Cruz",
    "ana@example.org",
    "Remove CV",
    "Thank you",
  ]) {
    const out = await chat(text, { stage: "consent" });
    assert.equal(out.inquiry, undefined, text);
    if (text === "Remove CV") assert.equal(out.state.stage, "consent");
  }
  assert.equal(calls.length, 0);
});

test("the screenshot sequence works on new and already waiting threads", async (t) => {
  const calls = mockRouting(t, []);
  const menu = await chat("hi");
  assert.equal(menu.reply?.options?.[0], "How to apply for FA");
  const waiting = await chat("how old is the advisor", menu.state);
  assert.ok(waiting.inquiry);
  for (const state of [
    waiting.state,
    { stage: "paused", handoff: true } as Thread,
  ]) {
    for (const question of [
      "how to become fa",
      "How do I become an FA?",
      "Paano po maging financial advisor",
      "what does a financial advisor do",
    ]) {
      const info = await chat(question, state);
      assert.ok(info.reply?.text.includes("insurance options"), question);
      assert.doesNotMatch(info.reply!.text, /full name|birth date/i);
      assert.equal(info.inquiry, undefined);
      const form = await chat(info.reply!.options![0], info.state);
      assert.match(form.reply!.text, /Full name/);
      assert.equal(form.state.stage, "consent");
    }
    assert.match((await chat("1", state)).reply!.text, /Full name/);
    assert.equal((await chat("how to apply for FA", state)).inquiry, undefined);
  }
  assert.equal(calls.length, 0);
});
test("Workers AI can distinguish a new topic from a detail sent to staff", async (t) => {
  const requests = mockRouting(t, [
    { intent: "follow_up" },
    { intent: "fa_info" },
    { intent: "plans", products: ["PRUShield"] },
  ]);
  const waiting = await chat("General inquiry");
  const extra = await chat("Preferably after lunch", waiting.state);
  assert.ok(extra.reply && extra.inquiry);
  const info = await chat(
    "curious about the path into this profession",
    extra.state,
  );
  assert.match(info.reply!.text, /insurance options/);
  assert.equal(info.inquiry, undefined);
  const quote = await chat("that hospital cover", waiting.state);
  assert.equal(quote.state.selectedPlan, "PRUShield");
  assert.equal(quote.inquiry, undefined);
  assert.ok(requests.every((request) => JSON.parse(request).waiting));
});
