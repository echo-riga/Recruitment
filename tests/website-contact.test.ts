import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { OPTIONS, POST } from "../src/app/api/website-contact/route";
import { websiteCategory } from "../src/lib/messenger-routing";
import { reviewDestination } from "../src/lib/review-destination";
import { notifyWebsite, websiteInput } from "../src/lib/website-contact";

const input = {
  id: randomUUID(),
  name: "Test Visitor",
  email: "test+website@example.org",
  phone: "+63 900 000 0000",
  message: "Please call me.",
};
const origin = "https://portfolio.example.org";
const sender = {
  url: "https://script.google.com/macros/s/example/exec",
  secret: randomUUID(),
};
process.env.CONTACT_WEBSITE_ORIGINS = origin;
delete process.env.CONTACT_MAIL_SECRET;
delete process.env.CLOUDFLARE_API_TOKEN;

test("only the configured site can post and no form field can override the recipient", async () => {
  const request = (data: object, source = origin) =>
    new Request("https://example.org/api/website-contact", {
      method: "POST",
      headers: { origin: source, "content-type": "application/json" },
      body: JSON.stringify(data),
    });
  assert.equal(
    OPTIONS(request(input)).headers.get("Access-Control-Allow-Origin"),
    origin,
  );
  assert.equal(
    (await POST(request(input, "https://other.example.org"))).status,
    403,
  );
  for (const change of [
    { to: "other@example.org" },
    { email: "a@example.org\nCc:b@example.org" },
    { company_url: "bot" },
    { message: "   " },
    { name: "broken\nheader" },
  ])
    assert.equal((await POST(request({ ...input, ...change }))).status, 400);
  assert.equal((await POST(request(input))).status, 503);
  assert.equal(websiteInput.safeParse(input).success, true);
});

test("website category fallback keeps ambiguous messages in General inquiries", async () => {
  for (const [text, category] of [
    ["How can I apply as a financial advisor?", "candidate"],
    ["I want to become a financial advisor", "candidate"],
    ["I would like a quotation", "client"],
    ["How much is life insurance monthly?", "client"],
    ["Can we meet on Friday?", "general"],
    ["Can I apply and get a quote?", "general"],
  ])
    assert.equal(await websiteCategory(text), category, text);
});

test("only signed, fixed-shape notifications go to Apps Script, and redirects use GET", async (t) => {
  let posts = 0;
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async (url: URL | string, init: RequestInit) => {
      if (String(url) === sender.url) {
        posts++;
        const data = JSON.parse(String(init.body));
        assert.deepEqual(JSON.parse(data.payload), input);
        assert.equal(
          data.signature,
          createHmac("sha256", sender.secret)
            .update("contact-v1\n" + data.time + "\n" + data.payload)
            .digest("base64"),
        );
        if (posts === 1) return Response.json({ status: "busy" });
        return Response.redirect(
          "https://script.googleusercontent.com/macros/echo",
          302,
        );
      }
      assert.equal(init.body, undefined);
      return Response.json({ status: "sent" });
    },
  );
  assert.equal(await notifyWebsite(input, sender), true);
  assert.equal(mock.mock.callCount(), 3);
});

test("Rigaecho opens original recruitment threads, and only composes for website visitors", async () => {
  process.env.GMAIL_MAILBOX = "rigaecho@gmail.com";
  const item = {
    id: input.id,
    sender: input.email,
    threadId: "gmail:test",
    version: "0123456789abcdef",
  };
  const original = new URL(
    (await reviewDestination({ ...item, channel: "gmail" }))!.href,
  );
  assert.equal(original.hash, "#all/" + item.version);
  assert.equal(
    original.searchParams.get("authuser"),
    process.env.GMAIL_MAILBOX,
  );
  const compose = new URL(
    (await reviewDestination({ ...item, channel: "website" }))!.href,
  );
  assert.equal(compose.searchParams.get("authuser"), process.env.GMAIL_MAILBOX);
  assert.equal(compose.searchParams.get("to"), input.email);
  assert.equal(compose.searchParams.get("view"), "cm");
  assert.ok(!compose.href.includes("plukagnesperalta"));
});
