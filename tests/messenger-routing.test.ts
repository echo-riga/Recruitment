import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { handleIntake } from "../src/lib/recruitment-intake";
import type { Thread } from "../src/lib/messenger";
import { planNames } from "../src/lib/insurance-plans";

const chat = (text: string, state?: Thread) =>
  handleIntake(state, { messenger: true, text });
function mockRouting(t: TestContext, answers: unknown[]) {
  const old = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test";
  t.after(() => {
    if (old === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = old;
  });
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (_: string, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)).messages[1].content);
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
  assert.deepEqual(mixed.reply?.options, ["Become an FA", "View plans"]);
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
