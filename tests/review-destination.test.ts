import test from "node:test";
import assert from "node:assert/strict";
import { reviewDestination } from "../src/lib/review-destination";

const row = {
  id: "entry",
  version: "abcdef1234567890",
  sender: "sender@example.org",
};
test("Gmail opens the receiving mailbox and uses a sender search for migrated reviews", async (t) => {
  const previous = process.env;
  process.env = { ...previous, GMAIL_MAILBOX: "office+reviews@example.org" };
  t.after(() => {
    process.env = previous;
  });
  const gmail = { ...row, channel: "gmail" as const, threadId: "gmail:hash" };
  const profile = await reviewDestination(gmail);
  assert.equal(profile?.name, process.env.GMAIL_MAILBOX);
  const url = new URL(profile!.href);
  assert.equal(url.origin, "https://mail.google.com");
  assert.equal(url.searchParams.get("authuser"), process.env.GMAIL_MAILBOX);
  assert.equal(url.hash, "#all/" + row.version);
  delete process.env.GMAIL_MAILBOX;
  const older = await reviewDestination({
    ...gmail,
    version: "application:gmail:hash",
  });
  assert.equal(older?.name, "RDFS Gmail");
  assert.equal(
    decodeURIComponent(new URL(older!.href).hash),
    "#search/from:" + row.sender,
  );
});

test("review links use each receiving Page's profile and validate its identity", async (t) => {
  const previous = process.env;
  process.env = {
    ...previous,
    FACEBOOK_PAGE_ID: "112",
    FACEBOOK_PAGE_ACCESS_TOKEN: "test-hire",
    FACEBOOK_INQUIRY_PAGE_ID: "223",
    FACEBOOK_INQUIRY_PAGE_ACCESS_TOKEN: "test-inquire",
  };
  t.after(() => {
    process.env = previous;
  });
  const calls = t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      const hire =
        new Headers(init.headers).get("authorization") === "Bearer test-hire";
      return Response.json({
        id: hire ? "112" : "223",
        name: hire ? "Hire Page" : "Inquire Page",
        picture: {
          data: {
            url: hire
              ? "https://example.org/hire.jpg"
              : "https://example.org/inquire.jpg",
          },
        },
      });
    },
  );
  const resolve = (threadId: string) =>
    reviewDestination({ ...row, channel: "facebook", threadId });
  const [hire, other, inquire] = await Promise.all([
    resolve("112:45"),
    resolve("112:46"),
    resolve("223:45"),
  ]);
  assert.equal(calls.mock.callCount(), 2);
  assert.deepEqual(hire, other);
  assert.deepEqual(hire, {
    name: "Hire Page",
    photo: "https://example.org/hire.jpg",
    href: "/api/recruits?view=messenger&id=entry",
  });
  assert.deepEqual(inquire, {
    name: "Inquire Page",
    photo: "https://example.org/inquire.jpg",
    href: "/api/recruits?view=messenger&id=entry",
  });
  assert.equal(await resolve("999:45"), undefined);
  process.env.FACEBOOK_INQUIRY_PAGE_ID = "999";
  assert.equal((await resolve("999:45"))?.name, "RDFS Inquire");
});
