import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { GET, POST, DELETE } from "../src/app/api/session/route";
import { authenticated, authConfigured, sessionSeconds } from "../src/lib/auth";
import { GET as records } from "../src/app/api/data/route";
import { GET as agency } from "../src/app/api/agency/route";
import { GET as recruits } from "../src/app/api/recruits/route";
import { GET as resume } from "../src/app/api/resume/route";

const origin = "https://rc-jade.vercel.app";
const email = "admin@example.org";
const password = "P".repeat(8);
function setup(t: TestContext) {
  const env = process.env;
  t.after(() => {
    process.env = env;
  });
  process.env = {
    ...env,
    DATABASE_URL: "test",
    ADMIN_EMAIL: email,
    ADMIN_PASSWORD: password,
    SESSION_SECRET: "s".repeat(32),
    VERCEL_ENV: "production",
    VERCEL_PROJECT_PRODUCTION_URL: "rc-jade.vercel.app",
  };
}
function login(data: unknown, from = origin) {
  return POST(
    new NextRequest(origin + "/api/session", {
      method: "POST",
      headers: { origin: from, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
  );
}

test("no public window or anonymous access to private records", async (t) => {
  setup(t);
  t.mock.method(Date, "now", () => Date.parse("2026-12-21T17:00:00+08:00"));
  assert.equal(await authenticated(), false);
  assert.deepEqual(await (await GET()).json(), {
    mode: "live",
    authenticated: false,
    configured: true,
    remaining: 0,
  });
  const request = new NextRequest(origin);
  for (const result of await Promise.all([
    records(),
    agency(),
    recruits(request),
    resume(request),
  ]))
    assert.equal(result.status, 401);
});

test("admin login fails closed for missing or invalid settings", async (t) => {
  setup(t);
  for (const [key, value] of [
    ["ADMIN_EMAIL", ""],
    ["ADMIN_EMAIL", "bad"],
    ["ADMIN_PASSWORD", ""],
    ["ADMIN_PASSWORD", "p".repeat(7)],
    ["SESSION_SECRET", "short"],
  ]) {
    const saved = process.env[key];
    process.env[key] = value;
    assert.equal(authConfigured(), false);
    const res = await login({ email, password });
    assert.equal(res.status, 503);
    assert.equal(res.headers.has("set-cookie"), false);
    process.env[key] = saved;
  }
});

test("both credentials are required and failures never identify the incorrect field", async (t) => {
  setup(t);
  assert.equal(
    (await login({ email, password }, "https://other.example")).status,
    403,
  );
  for (const body of [
    null,
    {},
    { email },
    { password },
    { email: "other@example.org", password },
    { email, password: password + " " },
    { email, password: [password] },
  ]) {
    const res = await login(body);
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), {
      error: "Incorrect email or password.",
    });
    assert.equal(res.headers.has("set-cookie"), false);
  }
});

test("valid credentials issue an eight-hour signed cookie and logout removes it", async (t) => {
  setup(t);
  const res = await login({ email: "  ADMIN@example.org ", password });
  assert.equal(res.status, 200);
  const cookie = res.cookies.get("rdfs-session")!;
  assert.ok(cookie.httpOnly);
  assert.equal(cookie.sameSite, "strict");
  assert.equal(cookie.maxAge, sessionSeconds);
  const { payload } = await jwtVerify(
    cookie.value,
    new TextEncoder().encode(process.env.SESSION_SECRET),
    { issuer: "rdfs", audience: "rdfs-admin", subject: email },
  );
  assert.equal(payload.exp! - payload.iat!, 28800);
  const out = await DELETE(
    new NextRequest(origin + "/api/session", {
      method: "DELETE",
      headers: { origin },
    }),
  );
  assert.equal(out.cookies.get("rdfs-session")?.value, "");
});
