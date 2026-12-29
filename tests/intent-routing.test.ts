import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { handleMail } from "../src/lib/gmail";
import { pageIntake } from "../src/lib/facebook-intake";
import type { Thread } from "../src/lib/messenger";

const signature = [
  "Best regards,",
  "",
  "Alex Example",
  "Assistant Unit Manager",
  "Example Life Insurance Agency | Pru Life UK",
  "Email: signature@example.org",
  "Phone: 09123456789",
].join("\r\n");
const link = "https://example.org/files/insurance-plans";
const mail = (text: string, subject = "", state?: Thread) =>
  handleMail(state, {
    text,
    subject,
    sender: "sender@example.org",
    mid: "1",
    thread: "a",
  });

function classifier(t: TestContext, answer: () => unknown) {
  const previous = process.env;
  process.env = {
    ...previous,
    CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
    CLOUDFLARE_API_TOKEN: "test",
  };
  t.after(() => {
    process.env = previous;
  });
  const inputs: string[] = [];
  t.mock.method(globalThis, "fetch", async (_: string, init: RequestInit) => {
    inputs.push(JSON.parse(String(init.body)).messages[1].content);
    const content = JSON.stringify(answer());
    return Response.json({ choices: [{ message: { content } }] });
  });
  return inputs;
}

test("shared files, greetings and routine mail with an insurance signature never reach AI or create leads", async (t) => {
  const inputs = classifier(t, () => ({ intent: "plans" }));
  for (const body of [
    link,
    "Hi",
    "Please see the attached file.",
    "Hello po\n" + link,
    "",
  ]) {
    const result = await mail(body + "\r\n\r\n" + signature);
    assert.deepEqual(result, { state: { stage: "menu" } });
  }
  const pending: Thread = {
    stage: "menu",
    quoteContact: { id: "q", question: "PRUShield", details: {} },
  };
  assert.deepEqual(
    await mail(link + "\n" + signature, "Re: Insurance", pending),
    { state: pending },
  );
  assert.equal(inputs.length, 0);
});

test("ambiguous actions in unrelated email subjects never start intake", async (t) => {
  classifier(t, () => ({ intent: "apply" }));
  for (const [subject, body] of [
    ["Loan application", "How do I apply?"],
    ["Software license", "I want a quote"],
  ]) {
    assert.deepEqual(await mail(body, subject), { state: { stage: "menu" } });
  }
});

test("real requests survive signature cleanup and only the request reaches AI", async (t) => {
  const inputs = classifier(t, () => ({
    intent: "plans",
    products: ["PRUShield"],
  }));
  for (const [body, subject] of [
    ["Interested in hospital insurance", ""],
    ["Thank you!\nWhat does PRUShield cover?", ""],
    ["Hi", "Tell me about PRUShield"],
  ]) {
    const result = await mail(body + "\n\n" + signature, subject);
    assert.equal(result.state.selectedPlan, "PRUShield");
  }
  assert.equal(inputs.length, 3);
  assert.doesNotMatch(
    inputs.join(""),
    /signature|regards|Agency|Manager|Alex/i,
  );
});

test("ignore is final on Gmail and both Pages, including a pending quote", async (t) => {
  const inputs = classifier(t, () => ({ intent: "ignore" }));
  for (const text of [
    "Sharing our hiring and recruitment plans",
    "Do you offer PRUShield?",
    "The financial advisor application spreadsheet is ready",
  ]) {
    for (const state of [
      { stage: "menu" },
      { stage: "client", clientPlan: "PRUShield" },
    ] as const) {
      assert.deepEqual(await mail(text, "", state), { state });
      for (const page of ["facebook", "inquiry"] as const)
        assert.deepEqual(await pageIntake(page, state, { text }), { state });
    }
  }
  assert.equal(inputs.length, 18);
});

test("an outage or invalid decision never turns incidental keywords into a sales pitch, application or handoff", async (t) => {
  let offline = true;
  classifier(t, () => {
    if (offline) throw new Error("offline");
    return { intent: "not-an-intent" };
  });
  for (offline of [true, false]) {
    for (const text of [
      "Sharing the life insurance report for your records.",
      "Our hiring team finished the application spreadsheet",
      "We are updating the PRUShield brochure.",
      "Please review the insurance plans in this document",
      "The claims department sent the file.",
      "Do you have plans for dinner?",
    ]) {
      const state: Thread = { stage: "menu" };
      assert.deepEqual(await mail(text), { state }, text);
      for (const page of ["facebook", "inquiry"] as const)
        assert.deepEqual(
          await pageIntake(page, state, { text }),
          { state },
          text,
        );
    }
    assert.equal(
      (await mail("I want to apply as a financial advisor")).state.stage,
      "consent",
    );
    assert.equal(
      (await mail("Do you offer PRUShield?")).state.selectedPlan,
      "PRUShield",
    );
  }
});
