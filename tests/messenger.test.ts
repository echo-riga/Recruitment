import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { extract, respond } from "../src/lib/messenger";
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
test("partial details stay in a draft, then update one candidate", () => {
  const draft = respond({ stage: "intake" }, "age: 23, taga Pasig");
  assert.ok(!draft.candidate);
  const first = respond(draft.state, "Juan Dela Cruz po, BSIT graduate.");
  assert.equal(first.candidate?.lastName, "Dela Cruz");
  assert.equal(first.candidate?.age, 23);
  assert.equal(first.candidate?.residence, "Pasig");
  assert.equal(first.candidate?.degree, "BSIT");
  assert.doesNotMatch(first.reply!.text, /residence|degree/);
  const more = respond(
    first.state,
    "09123456789, juan@example.com. Sa Makati ako nagwowork. Available lang ako weekends.",
    first.candidate,
  );
  assert.equal(more.state.stage, "complete");
  assert.equal(more.candidate?.id, first.candidate?.id);
  assert.equal(more.candidate?.employment, "Makati");
  assert.equal(more.candidate?.notes, "Available lang ako weekends");
  assert.equal(more.candidate?.phone, "09123456789");
  assert.equal(more.candidate?.email, "juan@example.com");
  assert.equal(
    respond(more.state, "Update Age: 24", more.candidate).candidate?.age,
    24,
  );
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
  assert.equal(b.candidate?.firstName, "Maria Ana");
});
test("Send API uses quick replies", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      assert.equal(body.message.quick_replies[0].payload, "Become an FA");
      assert.equal(body.recipient.id, "42");
      return new Response("ok");
    },
  );
  await send("42", respond({ stage: "menu" }, "Hi").reply!);
});
