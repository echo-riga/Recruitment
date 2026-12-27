import test from "node:test";
import assert from "node:assert/strict";
import { facebookProfile } from "../src/lib/facebook-profile";
import { handleIntake } from "../src/lib/recruitment-intake";
import type { Thread } from "../src/lib/messenger";

const chat = (text: string, state?: Thread) =>
  handleIntake(state, { messenger: true, text });

test("Messenger greets returning users and immediately queues general inquiries", async () => {
  const greeting = await chat("Hi", { stage: "consent" });
  assert.equal(greeting.state.stage, "menu");
  const help = await chat("General inquiry", greeting.state);
  assert.ok(help.inquiry);
  assert.match(help.reply!.text, /keep asking/i);
  const next = await chat("Are you open tomorrow?", help.state);
  assert.ok(next.inquiry);
  assert.match(next.reply!.text, /passed that along/i);
  assert.equal((await chat("Menu", next.state)).state.stage, "menu");
});

test("a client can change or decline a plan before sending the original question", async () => {
  const client = await chat("I want to get a quote");
  assert.match(client.reply!.text, /which plan/i);
  const first = await chat("Health", client.state);
  assert.equal(first.inquiry, undefined);
  assert.equal((await chat("No thanks", first.state)).state.stage, "menu");
  const change = await chat("Change plan", first.state);
  const question = "Can an advisor call tomorrow?";
  const confirm = await chat(question, change.state);
  assert.equal(confirm.inquiry, undefined);
  assert.ok(confirm.reply?.text.includes(question));
  const sent = await chat("Yes, send it", confirm.state);
  assert.ok(sent.inquiry);
  assert.equal(sent.inquiryMessage, question);
  assert.equal(sent.state.stage, "menu");
  assert.ok(sent.state.handoff);
  assert.equal(sent.candidate, undefined);
});

test("Facebook profiles are cached and unavailable profiles do not block inquiries", async (t) => {
  const oldPage = process.env.FACEBOOK_PAGE_ID;
  process.env.FACEBOOK_PAGE_ID = "111";
  t.after(() => {
    if (oldPage === undefined) delete process.env.FACEBOOK_PAGE_ID;
    else process.env.FACEBOOK_PAGE_ID = oldPage;
  });
  const old = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  process.env.FACEBOOK_PAGE_ACCESS_TOKEN = "test-token";
  t.after(() => {
    if (old === undefined) delete process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
    else process.env.FACEBOOK_PAGE_ACCESS_TOKEN = old;
  });
  const request = t.mock.method(globalThis, "fetch", async (url: string) =>
    url.includes("/123?")
      ? Response.json({
          first_name: "Ana",
          last_name: "Cruz",
          profile_pic: "https://example.org/photo",
        })
      : new Response(null, { status: 403 }),
  );
  assert.deepEqual(await facebookProfile("123"), {
    name: "Ana Cruz",
    photo: "https://example.org/photo",
  });
  await facebookProfile("123");
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(await facebookProfile("456"), {});
});

test("all quote categories and plan buttons return details before confirmation", async () => {
  const prompt = await chat("I want a quote");
  assert.equal(prompt.state.stage, "client");
  const all = await chat(
    "Ano po ang available na Pru Life UK plans?",
    prompt.state,
  );
  assert.ok(all.reply?.text.includes("PRULifetime Income"));
  const names = new Set();
  for (const category of all.reply!.options!.slice(0, -2)) {
    const list = await chat(category, all.state);
    assert.ok(!list.inquiry && !list.state.clientPlan);
    assert.ok(list.reply!.text.length <= 2000);
    for (const choice of list.reply!.options!.slice(0, -2)) {
      assert.ok(choice.length <= 20, choice);
      const details = await chat(choice, list.state);
      assert.ok(details.state.selectedPlan, choice);
      names.add(details.state.selectedPlan);
      assert.ok(!details.inquiry);
      assert.match(details.reply!.text, /advisor for a quote/);
    }
  }
  assert.equal(names.size, 17);
});

test("quote follow-ups keep context and wait for confirmation", async () => {
  const start = await chat("I want to get a quote");
  const prices = await chat("Magkano po?", start.state);
  assert.match(prices.reply!.text, /choose a plan/);
  assert.equal(prices.state.clientPlan, undefined);
  const details = await chat("Tell me about PRU Lifetime Income", start.state);
  assert.match(details.reply!.text, /5%/);
  const price = await chat("Magkano po?", details.state);
  assert.match(price.reply!.text, /personal quote/);
  assert.equal(price.inquiry, undefined);
  const sent = await chat("Opo", price.state);
  assert.equal(sent.inquiryMessage, "PRULifetime Income - Magkano po?");
  assert.ok(sent.inquiry);
  const browse = await chat("View plans", price.state);
  assert.equal(browse.state.clientPlan, undefined);
  assert.equal((await chat("yes", browse.state)).inquiry, undefined);
});

test("typed plan questions bypass the menu and preserve the question", async () => {
  const question = "Do u have a plan for PRULifetime Income?";
  for (const state of [undefined, (await chat("Hello")).state]) {
    const answer = await chat(question, state);
    assert.match(answer.reply!.text, /Yes, we offer PRULifetime Income.*5%/);
    assert.equal(answer.inquiry, undefined);
    assert.equal(answer.state.selectedPlan, "PRULifetime Income");
    const sent = await chat("Yes", answer.state);
    assert.ok(sent.inquiryMessage?.includes(question));
    assert.ok(sent.inquiry);
  }
});

test("direct goal and missing plan questions get specific responses", async () => {
  const health = await chat("May plan po ba kayo para sa cancer?");
  assert.match(health.reply!.text, /PRUCare Cancer Protect/);
  assert.doesNotMatch(health.reply!.text, /PRUSteady Income/);
  const school = await chat("Do you have a plan for college?");
  assert.match(school.reply!.text, /school expenses/);
  for (const question of [
    "Do you have a plan for pets?",
    "Do you have pet health insurance?",
    "Do you offer PRU Ultra?",
    "Do u have a plan for Plan 1?",
    "Meron po bang car insurance?",
    "Do you offer PRUUnlisted?",
  ]) {
    const answer = await chat(question, health.state);
    assert.match(answer.reply!.text, /couldn't find/);
    assert.equal(answer.inquiry, undefined);
    assert.equal((await chat("Opo", answer.state)).inquiryMessage, question);
  }
});

test("plan detection respects other paths", async () => {
  assert.equal((await chat("Are you available tomorrow?")).state.stage, "menu");
  assert.ok((await chat("Can I talk to an advisor about PRUShield?")).inquiry);
  const waiting = await chat("General inquiry");
  const followUp = await chat("Do you have PRUShield?", waiting.state);
  assert.match(followUp.reply!.text, /PRUShield/);
  assert.equal(followUp.inquiry, undefined);
});

test("a quote in review permits further questions without resending the request", async () => {
  const plan = await chat("PRUShield");
  const sent = await chat("Yes, send it", plan.state);
  assert.ok(sent.inquiry);
  assert.equal(sent.state.clientPlan, undefined);
  const price = await chat("Magkano po?", sent.state);
  assert.match(price.reply!.text, /PRUShield/);
  assert.equal(price.inquiry, undefined);
  const career = await chat("how to become fa", sent.state);
  assert.equal(career.reply?.options?.[0], "How to apply for FA");
  assert.equal(career.inquiry, undefined);
  const stop = await chat("Stop", sent.state);
  assert.equal((await chat("how to become fa", stop.state)).reply, undefined);
});
