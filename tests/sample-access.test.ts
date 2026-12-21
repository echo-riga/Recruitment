import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET, POST } from "../src/app/api/session/route";
import {
  sampleAccessUntil,
  authenticated,
  gmailConfigured,
} from "../src/lib/auth";

test("sample access is limited to the requested project and does not issue a session", async (t) => {
  const env = process.env;
  t.after(() => {
    process.env = env;
  });
  process.env = {
    ...env,
    VERCEL_ENV: "production",
    VERCEL_PROJECT_PRODUCTION_URL: "rc-jade.vercel.app",
    ADMIN_PASSWORD: "short",
    SESSION_SECRET: "short",
    GMAIL_WEBHOOK_SECRET: "",
  };
  const start = Date.parse("2026-12-21T15:10:00+08:00");
  const end = start + 86400000;
  let time = start - 1;
  t.mock.method(Date, "now", () => time);
  assert.equal(await authenticated(), false);
  time = start;
  assert.equal(sampleAccessUntil(), end);
  assert.equal(await authenticated(), true);
  assert.equal(gmailConfigured(), false);
  const info = await (await GET()).json();
  assert.equal(info.authenticated, true);
  assert.equal(info.passwordRequired, false);
  assert.equal(info.publicUntil, end);
  const res = await POST(
    new NextRequest("https://rc-jade.vercel.app/api/session", {
      method: "POST",
      headers: { origin: "https://rc-jade.vercel.app" },
    }),
  );
  assert.equal(res.headers.has("set-cookie"), false);
  process.env.VERCEL_ENV = "preview";
  assert.equal(await authenticated(), false);
  process.env.VERCEL_ENV = "production";
  process.env.VERCEL_PROJECT_PRODUCTION_URL = "different.example.org";
  assert.equal(await authenticated(), false);
  process.env.VERCEL_PROJECT_PRODUCTION_URL = "rc-jade.vercel.app";
  time = end - 1;
  assert.equal(await authenticated(), true);
  time = end;
  assert.equal(await authenticated(), false);
  const expired = await (await GET()).json();
  assert.equal(expired.passwordRequired, true);
  assert.equal(expired.configured, false);
});
