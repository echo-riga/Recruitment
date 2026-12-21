import { test } from "node:test";
import assert from "node:assert/strict";
import { handleIntake, missingFields } from "../src/lib/recruitment-intake";
import { handleMail } from "../src/lib/gmail";
import type { Thread } from "../src/lib/messenger";
import { missingContact, readContact } from "../src/lib/quote-contact";

  assert.equal(readContact("View plans", {}), undefined);
  assert.equal(readContact("Life and accident", {}), undefined);
delete process.env.CLOUDFLARE_API_TOKEN;
const chat = (text: string, state?: Thread) =>
  handleIntake(state, { text, messenger: true });
const mail = (text: string, state?: Thread) =>
  handleMail(state, {
    text,
    thread: "one",
    mid: "two",
    subject: "",
    sender: "ana@example.org",
  });

test("confirmed quote asks only for client details and preserves the original question through corrections", async () => {
  const plan = await chat("Do you offer PRUShield?");
  assert.equal(plan.quoteUpdate, undefined);
  assert.equal((await chat("No thanks", plan.state)).quoteUpdate, undefined);
  const quote = await chat("Yes", plan.state);
  assert.match(
    quote.reply!.text,
    /Full name[\s\S]*Phone number[\s\S]*Email[\s\S]*Address/,
  );
  assert.doesNotMatch(quote.reply!.text, /Birth date|Course|work location/i);
  assert.equal(missingContact(quote.quoteUpdate!.details).length, 4);
  const partial = await chat("Name: Ana Cruz\nPhone: 09171234567", quote.state);
  assert.equal(partial.inquiry, undefined);
  assert.deepEqual(missingContact(partial.quoteUpdate!.details), [
    "email",
    "address",
  ]);
  assert.doesNotMatch(partial.reply!.text, /name|phone/i);
  const correction = await chat(
    "Phone: 09171234568\nEmail: not-valid",
    partial.state,
  );
  assert.equal(correction.quoteUpdate!.details.phone, "09171234568");
  assert.equal(correction.quoteUpdate!.details.email, undefined);
  const done = await chat(
    "ana@example.org\n123 Main Street, Pasig",
    correction.state,
  );
  assert.equal(done.quoteUpdate!.id, quote.quoteUpdate!.id);
  assert.ok(done.quoteUpdate!.question.includes("PRUShield"));
  assert.deepEqual(missingContact(done.quoteUpdate!.details), []);
  assert.equal(done.state.quoteContact, undefined);
  assert.equal(done.candidate, undefined);
  assert.match(done.reply!.text, /follow up/);
});

test("Gmail prefills the sender and accepts a corrected email and plain contact lines", async () => {
  const plan = await mail("Tell me about PRULifetime Income");
  const quote = await mail("Opo", plan.state);
  assert.deepEqual(quote.quoteUpdate!.details, { email: "ana@example.org" });
  assert.doesNotMatch(quote.reply!.text, /• Email/);
  const done = await mail(
    "Ana Cruz\n09171234567\nother@example.org\nPasig City\n> old message",
    quote.state,
  );
  assert.deepEqual(done.quoteUpdate!.details, {
    name: "Ana Cruz",
    phone: "09171234567",
    email: "other@example.org",
    address: "Pasig City",
  });
  assert.equal(done.state.quoteContact, undefined);
});

test("quote replies and interruptions never overwrite an applicant draft", async () => {
  const initial = await chat("Full name: Rosa Reyes", { stage: "consent" });
  assert.equal(missingFields(initial.state.draft!).length, 6);
  const plan = await chat("Do you offer PRUShield?", initial.state);
  const quote = await chat("Yes", plan.state);
  const follow = await chat("How old is the advisor?", quote.state);
  assert.ok(follow.inquiry);
  assert.equal(follow.quoteUpdate, undefined);
  const partial = await chat("Ana Cruz", follow.state);
  assert.equal(partial.quoteUpdate?.details.name, "Ana Cruz");
  assert.deepEqual(partial.state.draft, initial.state.draft);
  const stop = await chat("STOP", partial.state);
  assert.equal(stop.state.quoteContact, undefined);
  assert.equal(stop.state.stage, "paused");
  const resume = await chat("Apply", partial.state);
  assert.equal(resume.state.stage, "intake");
  assert.deepEqual(resume.state.draft, initial.state.draft);
});

test("ordinary inquiries never trigger a contact form", async () => {
  const help = await chat("Talk to an advisor");
  assert.equal(help.quoteUpdate, undefined);
  assert.equal(help.state.quoteContact, undefined);
  const service = await chat("Yes", {
    stage: "client",
    clientPlan: "Are you open tomorrow?",
    inquiryKind: "general",
  });
  assert.ok(service.inquiry);
  assert.equal(service.quoteUpdate, undefined);
  assert.equal(readContact("Do you offer another plan?", {}), undefined);
  assert.deepEqual(
    readContact(
      "Ana Cruz, 09171234567, ana@example.org, 123 Main St, Pasig",
      {},
    ),
    {
      name: "Ana Cruz",
      phone: "09171234567",
      email: "ana@example.org",
      address: "123 Main St, Pasig",
    },
  );
});
