import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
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
export const sessionSeconds = 8 * 60 * 60;
export function sameOrigin(req: Request) {
  const url = new URL(req.url);
  // Next.js normalizes loopback IPs to localhost. Retain the actual browser host and port.
  if (url.hostname === "localhost") {
    const host = req.headers.get("host");
    if (host === "127.0.0.1" + (url.port ? ":" + url.port : ""))
      url.hostname = "127.0.0.1";
  }
  return req.headers.get("origin") === url.origin;
}
function adminEmail() {
  return process.env.ADMIN_EMAIL?.trim().toLowerCase();
}
export function authConfigured() {
  return (
    z.email().safeParse(adminEmail()).success &&
    (process.env.SESSION_SECRET?.trim().length ?? 0) >= 32 &&
    (process.env.ADMIN_PASSWORD?.trim().length ?? 0) >= 16
  );
}
export function matchesAdmin(email: unknown, password: unknown) {
  const emailMatches = matchesSecret(
    typeof email === "string" ? email.trim().toLowerCase() : "",
    adminEmail(),
  );
  const passwordMatches = matchesSecret(password, process.env.ADMIN_PASSWORD);
  return emailMatches && passwordMatches;
}
export async function sessionRemaining() {
  if (!authConfigured()) return 0;
  try {
    const token = (await cookies()).get("rdfs-session")?.value;
    if (!token) return 0;
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(process.env.SESSION_SECRET),
      {
        algorithms: ["HS256"],
        issuer: "rdfs",
        audience: "rdfs-admin",
        subject: adminEmail(),
        requiredClaims: ["exp", "iat"],
        maxTokenAge: sessionSeconds,
      },
    );
    return Math.max(0, (payload.exp ?? 0) - Math.floor(Date.now() / 1000));
  } catch {
    return 0;
  }
}
export async function authenticated() {
  return (await sessionRemaining()) > 0;
}
export async function createSession() {
  if (!authConfigured()) throw new Error("Administrator login is unavailable.");
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(adminEmail()!)
    .setIssuer("rdfs")
    .setAudience("rdfs-admin")
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + sessionSeconds)
    .sign(new TextEncoder().encode(process.env.SESSION_SECRET));
}
