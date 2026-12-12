import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
export function authConfigured() {
  return !!(
    process.env.ADMIN_EMAIL &&
    process.env.ADMIN_PASSWORD &&
    process.env.SESSION_SECRET &&
    process.env.SESSION_SECRET.length >= 32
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
    return payload.sub === process.env.ADMIN_EMAIL;
  } catch {
    return false;
  }
}
export async function createSession() {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(process.env.ADMIN_EMAIL!)
    .setIssuer("rdfs")
    .setAudience("rdfs-admin")
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(new TextEncoder().encode(process.env.SESSION_SECRET));
}
