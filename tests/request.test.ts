import { test } from "node:test";
import assert from "node:assert/strict";
import { requestJson } from "../src/lib/request";
test("a stalled request times out with a readable recovery message", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    (_url: string, options: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        options.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      }),
  );
  await assert.rejects(
    requestJson("/api/data", {}, 10),
    /request took too long.*Reload/,
  );
});
test("server errors and connectivity errors remain readable", async (t) => {
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(JSON.stringify({ error: "Unable to save this record." }), {
        status: 503,
      }),
  );
  await assert.rejects(requestJson("/api/data"), /Unable to save this record/);
  mock.mock.mockImplementation(async () => {
    throw new TypeError("fetch failed");
  });
  await assert.rejects(requestJson("/api/data"), /Check your connection/);
});
