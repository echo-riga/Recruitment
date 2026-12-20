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
    authConfigured() &&
    (process.env.GMAIL_WEBHOOK_SECRET?.length ?? 0) >= 32
  );
}
export function authConfigured() {
  return !!(
    process.env.SESSION_SECRET &&
    process.env.SESSION_SECRET.length >= 32 &&
    (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length >= 16)
  );
}
export async function authenticated() {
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
