import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { createHash, timingSafeEqual } from "node:crypto";
export function matchesSecret(input: unknown, secret: string | undefined) {
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return (
    !!secret &&
    typeof input === "string" &&
    timingSafeEqual(digest(input), digest(secret))
  );
}
export function gmailConfigured() {
  return (
    !!process.env.DATABASE_URL &&
    (process.env.GMAIL_WEBHOOK_SECRET?.length ?? 0) >= 32
  );
}
// Temporary access to the hosted sample workspace only. Never use a request
// Host header to decide whether access to a database is public.
export function sampleAccessUntil() {
  const now = Date.now();
  const end = Date.parse("2026-12-22T15:10:00+08:00");
  return process.env.VERCEL_ENV === "production" &&
    process.env.VERCEL_PROJECT_PRODUCTION_URL === "rc-jade.vercel.app" &&
    now >= Date.parse("2026-12-21T15:10:00+08:00") &&
    now < end
    ? end
    : null;
}
export function authConfigured() {
  return !!(
    process.env.SESSION_SECRET &&
    process.env.SESSION_SECRET.length >= 32 &&
    (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length >= 16)
  );
}
export async function authenticated() {
  if (sampleAccessUntil()) return true;
  if (!authConfigured()) return false;
  try {
    const token = (await cookies()).get("rdfs-session")?.value;
    if (!token) return false;
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(process.env.SESSION_SECRET),
      { algorithms: ["HS256"], issuer: "rdfs", audience: "rdfs-admin" },
    );
    return (
      payload.sub === (process.env.ADMIN_PASSWORD ? "admin" : "shared-demo")
    );
  } catch {
    return false;
  }
}
export async function createSession() {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(process.env.ADMIN_PASSWORD ? "admin" : "shared-demo")
    .setIssuer("rdfs")
    .setAudience("rdfs-admin")
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(new TextEncoder().encode(process.env.SESSION_SECRET));
}
