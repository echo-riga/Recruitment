import { createHmac } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { gmailConfigured } from "./auth";

export const testerEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email()
  .regex(/^[a-z0-9_+.'%-]+@[a-z0-9.-]+\.[a-z]{2,}$/);
const audience = "gmail-poll-tester";
const lifetime = 8 * 3600;
function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.trim().length < 32)
    throw new Error("Missing session key");
  return new TextEncoder().encode(secret);
}
export function issueTesterLink(email: string) {
  return new SignJWT({ role: "tester" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("rdfs")
    .setAudience(audience)
    .setSubject(testerEmail.parse(email))
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(key());
}
export async function testerIdentity(token: string) {
  try {
    const { payload } = await jwtVerify(token, key(), {
      issuer: "rdfs",
      audience,
      algorithms: ["HS256"],
      requiredClaims: ["iat", "exp", "sub"],
      maxTokenAge: lifetime,
    });
    if (payload.role === "tester") return testerEmail.parse(payload.sub);
  } catch {
    /* Invalid or expired link. */
  }
  return null;
}
function deployment() {
  const url = process.env.GMAIL_POLL_URL?.trim();
  return url &&
    /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/.test(url)
    ? url
    : undefined;
}
export function pollConfigured() {
  return gmailConfigured() && !!deployment();
}

const result = z.object({
  status: z.enum(["ok", "busy", "disabled", "failed", "denied", "install"]),
  sent: z.number().int().nonnegative().default(0),
  noReply: z.number().int().nonnegative().default(0),
  manualReview: z.number().int().nonnegative().default(0),
  alreadyProcessed: z.number().int().nonnegative().default(0),
});
export async function runGmailPoll(sender: string | null) {
  const scope = sender === null ? "all" : testerEmail.parse(sender);
  return result.parse(await scriptRequest(scope));
}

async function scriptRequest(scope: string): Promise<unknown> {
  const url = deployment(),
    secret = process.env.GMAIL_WEBHOOK_SECRET;
  if (!url || !secret || secret.length < 32)
    throw new Error("Missing poll configuration");
  const profile = scope === "profile";
  const prefix = profile ? "gmail-profile-v1" : "gmail-poll-v1";
  const time = Date.now();
  const signature = createHmac("sha256", secret)
    .update(prefix + "\n" + time + "\n" + scope)
    .digest("base64");
  const signal = AbortSignal.timeout(profile ? 10000 : 50000);
  return postAppsScript(url, { scope, time, signature }, signal);
}

export async function postAppsScript(
  url: string,
  body: object,
  signal: AbortSignal,
) {
  let response = await fetch(url, {
    method: "POST",
    redirect: "manual",
    cache: "no-store",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  // Apps Script ContentService serves the result via a one-time Google URL.
  if ([302, 303].includes(response.status)) {
    const location = new URL(response.headers.get("location") ?? "");
    if (location.origin !== "https://script.googleusercontent.com")
      throw new Error("Unexpected deployment redirect");
    response = await fetch(location, {
      redirect: "error",
      cache: "no-store",
      signal,
    });
  }
  if (!response.ok) throw new Error("Poll unavailable");
  return response.json();
}

const mailboxSchema = z.object({
  email: testerEmail,
  name: z.string().trim().min(1).max(200).optional().catch(undefined),
  photo: z
    .url({ protocol: /^https$/, hostname: /^lh\d+\.googleusercontent\.com$/ })
    .max(2048)
    .optional()
    .catch(undefined),
});
type Mailbox = z.infer<typeof mailboxSchema>;
let mailboxCache:
  | {
      url: string;
      expires: number;
      value: Promise<Mailbox | null>;
    }
  | undefined;

export function gmailMailboxProfile(): Promise<Mailbox | null> {
  const url = deployment();
  if (!url || !process.env.GMAIL_WEBHOOK_SECRET) return Promise.resolve(null);
  if (mailboxCache?.url === url && mailboxCache.expires > Date.now())
    return mailboxCache.value;
  const value = scriptRequest("profile")
    .then((response) => mailboxSchema.parse(response))
    .catch(() => null);
  const entry = { url, expires: Date.now() + 300000, value };
  mailboxCache = entry;
  void value.then((profile) => {
    if (!profile?.photo) entry.expires = Date.now() + 30000;
  });
  return value;
}
