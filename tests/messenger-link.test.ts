import test from "node:test";
import assert from "node:assert/strict";
import { messengerDestination } from "../src/lib/facebook-profile";

test("Messenger opens Meta's thread link or falls back to the Page inbox", async (t) => {
  const original = process.env;
  process.env = {
    ...original,
    FACEBOOK_PAGE_ID: "123",
    FACEBOOK_PAGE_ACCESS_TOKEN: "test-token",
  };
  t.after(() => {
    process.env = original;
  });
  let link = "/Example/inbox/456/";
  t.mock.method(globalThis, "fetch", async (input: URL) => {
    assert.equal(input.searchParams.get("user_id"), "789");
    return Response.json({ data: [{ link }] });
  });
  assert.equal(
    await messengerDestination("789"),
    "https://www.facebook.com/Example/inbox/456/",
  );
  const fallback =
    "https://business.facebook.com/latest/inbox/messenger?asset_id=123";
  link = "//example.com/inbox/456/";
  assert.equal(await messengerDestination("789"), fallback);
  link = "";
  assert.equal(await messengerDestination("789"), fallback);
});
