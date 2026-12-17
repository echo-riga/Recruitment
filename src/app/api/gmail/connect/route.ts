import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authenticated } from "@/lib/auth";
import { gmailAuthorizationUrl, gmailConfigured } from "@/lib/gmail";

export async function GET(request: Request) {
  if (!(await authenticated())) return new Response("Sign in required", { status: 401 });
  if (!gmailConfigured()) return new Response("Configure Gmail OAuth credentials first.", { status: 503 });
  const state = randomBytes(24).toString("base64url");
  const response = NextResponse.redirect(gmailAuthorizationUrl(state, new URL(request.url).origin));
  response.cookies.set("gmail-oauth-state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/gmail/callback",
    maxAge: 600,
  });
  return response;
}
