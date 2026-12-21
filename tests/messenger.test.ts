import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { extract, respond } from "../src/lib/messenger";
import { getAge } from "../src/lib/model";
import { events, send, signed } from "../src/lib/facebook";
import { GET, POST } from "../src/app/api/webhooks/facebook/route";

test("verification challenge, invalid tokens and signed wrong-Page events", async () => {
  Object.assign(process.env, {
    FACEBOOK_VERIFY_TOKEN: "test",
    FACEBOOK_APP_SECRET: "secret",
    FACEBOOK_PAGE_ID: "123",
    FACEBOOK_PAGE_ACCESS_TOKEN: "fake",
  });
  const req = (v: string) =>
    new Request(
      "https://example.org/?hub.mode=subscribe&hub.challenge=0012&hub.verify_token=" +
        v,
    );
  assert.equal(await (await GET(req("test"))).text(), "0012");
  assert.equal((await GET(req("bad"))).status, 403);
  const body = JSON.stringify({ object: "page", entry: [{ id: "456" }] });
  const signature =
    "sha256=" + createHmac("sha256", "secret").update(body).digest("hex");
  assert.ok(!signed(Buffer.from(body + " "), signature, "secret"));
  const post = (sig: string) =>
    POST(
      new Request("https://example.org/", {
        method: "POST",
        headers: { "x-hub-signature-256": sig },
        body,
      }),
    );
  assert.equal((await post("wrong")).status, 403);
  assert.equal((await post(signature)).status, 200);
});
test("quick replies, human takeover, no bot loops or stale deliveries", () => {
  const base = {
    timestamp: Date.now(),
    sender: { id: "1" },
    recipient: { id: "2" },
  };
  const echo = { ...base, sender: base.recipient, recipient: base.sender };
  const payload = {
    object: "page",
    entry: [
      {
        id: "2",
        messaging: [
          {
            ...base,
            message: {
              mid: "a",
              text: "button",
              quick_reply: { payload: "Become an FA" },
            },
          },
          {
            ...base,
            timestamp: Date.now() - 90000000,
            message: { mid: "old", text: "Hi" },
          },
          { ...echo, message: { mid: "b", is_echo: true, app_id: 123 } },
          { ...echo, message: { mid: "c", is_echo: true } },
        ],
      },
    ],
  };
  const rows = events(payload, "2");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].text, "Become an FA");
  assert.equal(rows[1].manual, true);
  assert.equal(rows[0].id, rows[1].id);
});
test("collects only after consent and pauses for a human", () => {
  const greet = respond({ stage: "menu" }, "Hi");
  assert.equal(greet.reply?.options?.length, 3);
  const consent = respond(greet.state, "Become an FA");
  assert.equal(
    respond(consent.state, "Ana Cruz, age 23").state.draft,
    undefined,
  );
  assert.equal(respond(consent.state, "I agree").state.stage, "intake");
  const handoff = respond(greet.state, "General inquiry");
  assert.equal(respond(handoff.state, "Question").reply, undefined);
  assert.equal(respond(handoff.state, "Menu").state.stage, "menu");
});
test("each confirmation saves a separate candidate, including after review", () => {
  const draft = respond({ stage: "intake" }, "age: 23, taga Pasig");
  assert.ok(!draft.candidate);
  const first = respond(draft.state, "Juan Dela Cruz po, BSIT graduate.");
  assert.equal(first.state.draft?.lastName, "Dela Cruz");
  assert.equal(first.state.draft?.age, 23);
  assert.equal(first.state.draft?.residence, "Pasig");
  assert.equal(first.state.draft?.degree, "BSIT");
  assert.doesNotMatch(first.reply!.text, /residence|degree/);
  const rest = respond(
    first.state,
    "09123456789, juan@example.com. Sa Makati ako nagwowork. Available lang ako weekends.",
    first.candidate,
  );
  assert.equal(rest.state.asked, "birthDate");
  const summary = respond(rest.state, "Skip for now");
  assert.equal(summary.state.stage, "review");
  assert.equal(summary.candidate, undefined);
  const more = respond(summary.state, "Yes, save it");
  assert.equal(more.state.stage, "complete");
  assert.equal(more.candidate?.employment, "Makati");
  assert.equal(more.candidate?.notes, "Available lang ako weekends");
  assert.equal(more.candidate?.phone, "09123456789");
  assert.equal(more.candidate?.email, "juan@example.com");
  const change = respond(more.state, "Update Age: 24", more.candidate);
  const confirmed = respond(change.state, "Yes, save it", more.candidate);
  assert.equal(confirmed.candidate?.age, 24);
  assert.notEqual(confirmed.candidate?.id, more.candidate?.id);
  assert.equal(more.candidate?.age, 23);
});
test("age patterns, ambiguity and corrections", () => {
  for (const phrase of [
    "my age is 19",
    "Age: 19",
    "19 age",
    "19 na po ako",
    "I'm 19",
    "19 years old",
  ])
    assert.equal(extract(phrase, {}).details.age, 19);
  assert.ok(extract("age 18, age 19", {}).clarify);
  assert.equal(extract("Age: 18", { age: 19 }).details.age, 19);
  assert.equal(extract("Ay sorry, 21 pala ako", { age: 19 }).details.age, 21);
  assert.equal(extract("18", {}).details.age, undefined);
});
test("separate first and last names can arrive in any order", () => {
  const a = respond({ stage: "intake" }, "Last name: Santos");
  assert.equal(a.state.draft?.lastName, "Santos");
  const b = respond(a.state, "First name: Maria Ana");
  assert.equal(b.state.draft?.firstName, "Maria Ana");
});
test("natural sentences and reversed labels from the Page conversation", () => {
  const greeting = respond({ stage: "menu" }, "Hi");
  assert.equal(respond(greeting.state, "Hi").reply, undefined);
  const consent = respond(greeting.state, "Become an FA");
  const first = respond(consent.state, "Yes, that’s okay");
  assert.equal(first.state.asked, undefined);
  assert.match(first.reply!.text, /one message/);
  const name = respond(first.state, "John Doe is my name\nAge is 21");
  assert.equal(name.state.asked, "birthDate");
  const skip = respond(name.state, "Skip for now");
  assert.equal(skip.state.asked, "residence");
  const contact = respond(
    skip.state,
    "demo@example.org\nBSIT degree\nPasig city\nOrtigas Pasig work location",
  );
  assert.equal(contact.state.asked, "phone");
  const check = respond(
    contact.state,
    "09990000000\nCity of residence is pasig\nwork location is pasig",
  );
  assert.equal(check.candidate, undefined);
  assert.equal(check.state.stage, "review");
  assert.deepEqual(check.state.draft, {
    firstName: "John",
    lastName: "Doe",
    age: 21,
    email: "demo@example.org",
    degree: "BSIT",
    residence: "Pasig City",
    employment: "Ortigas Pasig",
    phone: "09990000000",
  });
  const edit = respond(check.state, "Change something");
  const work = respond(edit.state, "Work location");
  const review = respond(work.state, "Makati");
  assert.equal(review.state.draft?.employment, "Makati");
  assert.equal(
    respond(review.state, "Yes, save it").candidate?.employment,
    "Makati",
  );
});
test("one short answer at a time, optional skips and private staff notes", () => {
  let step = respond({ stage: "consent" }, "Opo");
  for (const answer of [
    "Name is Ana Cruz",
    "Skip for now",
    "22",
    "pasig",
    "Not working",
    "BSIT",
    "Skip for now",
    "Skip for now",
  ])
    step = respond(step.state, answer);
  assert.equal(step.state.stage, "review");
  assert.equal(step.state.draft?.residence, "Pasig");
  const saved = respond(step.state, "Yes, save it");
  const existing = {
    ...saved.candidate!,
    notes: "private note",
    exam: "Passed" as const,
  };
  const review = respond(saved.state, "Review my details", existing);
  assert.doesNotMatch(review.reply!.text, /private note/);
  const result = respond(review.state, "Yes", existing);
  assert.equal(result.candidate?.notes, "");
  assert.equal(result.candidate?.exam, "Unknown");
  assert.notEqual(result.candidate?.id, existing.id);
  const restart = respond(saved.state, "Start over", existing);
  const fresh = respond(restart.state, "Yes, that’s okay", existing);
  assert.match(fresh.reply!.text, /Full name:[\s\S]+Email:/);
  assert.deepEqual(fresh.state.draft, {});
  assert.equal(fresh.candidate, undefined);
  const jose = respond(fresh.state, "Jose Cruz", existing);
  const summary = respond(jose.state, "Review my details", existing);
  const second = respond(summary.state, "Yes, save it", existing);
  assert.notEqual(second.candidate?.id, existing.id);
  assert.equal(second.candidate?.firstName, "Jose");
  assert.equal(second.candidate?.residence, "");
  assert.equal(second.candidate?.age, null);
  assert.equal(second.candidate?.notes, "");
  assert.equal(second.candidate?.exam, "Unknown");
  assert.equal(existing.firstName, "Ana");
  assert.equal(existing.exam, "Passed");
});
test("unlabeled answers keep both locations while contact details are corrected", () => {
  const start = respond({ stage: "consent" }, "Yes");
  const reply = respond(
    start.state,
    'Ana Cruz\n02/01/2005\nCainta\nOrtigas\nBSIT\n0947123456\nana"example.org',
  );
  assert.equal(reply.state.draft?.residence, "Cainta");
  assert.equal(reply.state.draft?.employment, "Ortigas");
  assert.equal(reply.state.draft?.degree, "BSIT");
  assert.equal(reply.state.draft?.notes, undefined);
  assert.equal(reply.state.asked, "phone");
  assert.match(reply.reply!.text, /10 digits.*11 digits/);
  const phone = respond(reply.state, "09171234567");
  assert.equal(phone.state.asked, "email");
  assert.match(phone.reply!.text, /missing the @ symbol/);
  const typo = respond(phone.state, "ana@gmial.com");
  assert.match(typo.reply!.text, /Did you mean @gmail\.com/);
  assert.equal(typo.state.draft?.email, undefined);
  const fixed = respond(typo.state, "ana@example.org");
  assert.equal(fixed.state.stage, "review");
  assert.deepEqual(fixed.state.issues, {});
  const together = respond(reply.state, "09171234567\nana@example.org");
  assert.equal(together.state.stage, "review");
  assert.deepEqual(together.state.draft, fixed.state.draft);
});

test("blank lines in unlabeled answers preserve the other fields", () => {
  const start = respond({ stage: "consent" }, "Yes");
  const fields = ["firstName", "birthDate", "residence", "employment", "degree", "phone", "email"];
  const answers = ["Ana Cruz", "02/01/2005", "Cainta", "Ortigas", "BSIT", "09171234567", "ana@example.org"];
  fields.forEach((field, index) => {
    const lines = [...answers];
    lines[index] = "";
    const partial = respond(start.state, lines.join("\r\n"));
    assert.equal(partial.state.asked, field);
    assert.equal(respond(partial.state, answers[index]).state.stage, "review");
  });
});

test("the opening form goes to review or asks only for missing details", () => {
  const start = respond({ stage: "consent" }, "Yes");
  const form = start.reply!.text.split("\n\n")[1].split("\n");
  const values = ["Ana Cruz", "02/01/2000", "Pasig", "Makati", "BSIT", "09171234567", "ana@example.org"];
  assert.equal(form.length, values.length);
  const answer = () => form.map((label, i) => label + " " + values[i]).join("\n");
  assert.equal(respond(start.state, answer()).state.stage, "review");
  values[3] = "";
  const partial = respond(start.state, answer());
  assert.equal(partial.state.asked, "employment");
  assert.ok(!partial.state.draft?.notes);
  assert.equal(respond(partial.state, "Makati").state.stage, "review");
});
test("birth date replaces the age question, can be corrected and stays current in Manila", () => {
  const start = respond({ stage: "intake" }, "Ana Cruz");
  assert.equal(start.state.asked, "birthDate");
  for (const value of [
    "February 1, 2005",
    "Feb 1st 2005",
    "02/01/2005",
    "2005-02-01",
    "Birthday ko ay 1 Feb 2005",
  ]) {
    const step = respond(start.state, value);
    assert.equal(step.state.draft?.birthDate, "2005-02-01", value);
    assert.equal(step.state.asked, "residence");
    assert.equal(step.state.draft?.notes, undefined);
  }
  const multi = respond(
    { stage: "intake" },
    "Ana Cruz, age 39, born February 1, 2005, taga Pasig",
  );
  assert.equal(multi.state.asked, "employment");
  const review = respond(multi.state, "Review my details");
  assert.match(review.reply!.text, /Birth date: February 1, 2005/);
  assert.ok(
    review.reply!.text.includes(
      "Age: " + getAge({ birthDate: "2005-02-01", age: null }),
    ),
  );
  const saved = respond(review.state, "Yes, save it").candidate!;
  assert.equal(saved.birthDate, "2005-02-01");
  assert.equal(getAge(saved, new Date("2026-01-31T15:59:59Z")), 20);
  assert.equal(getAge(saved, new Date("2026-01-31T16:00:00Z")), 21);
  const edit = respond(review.state, "Change something");
  assert.ok(!edit.reply?.options?.includes("Age"));
  const change = respond(edit.state, "Birth date");
  const changed = respond(change.state, "2004-02-29");
  assert.equal(changed.state.draft?.birthDate, "2004-02-29");
  assert.equal(
    changed.state.draft?.age,
    getAge({ birthDate: "2004-02-29", age: null }),
  );
});
test("invalid and future birth dates are rechecked without adding notes", () => {
  const start = respond({ stage: "intake" }, "Ana Cruz");
  for (const value of [
    "02/29/2005",
    "February 31, 2005",
    "2099-12-01",
    "01/02/03",
  ]) {
    const step = respond(start.state, value);
    assert.equal(step.state.asked, "birthDate");
    assert.match(step.reply!.text, /check that date/);
    assert.equal(step.state.draft?.notes, undefined);
    assert.ok(!step.state.draft?.birthDate);
  }
});
test("Send API uses quick replies", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      assert.equal(body.message.quick_replies[0].payload, "How to apply for FA");
      assert.equal(body.recipient.id, "42");
      return new Response("ok");
    },
  );
  await send("42", respond({ stage: "menu" }, "Hi").reply!);
});
