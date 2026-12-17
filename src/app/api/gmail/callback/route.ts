import { NextRequest, NextResponse } from "next/server";
import {
  exchangeAuthorizationCode,
  gmailProfileEmail,
  saveGmailConnection,
} from "@/lib/gmail";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const fail = (message: string) => {
    const response = NextResponse.redirect(new URL(`/?gmail_error=${encodeURIComponent(message)}`, origin));
    response.cookies.set("gmail-oauth-state", "", {
      path: "/api/gmail/callback",
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
    return response;
  };
  if (request.nextUrl.searchParams.has("error")) return fail("Google authorization was cancelled or denied.");
  const expected = request.cookies.get("gmail-oauth-state")?.value;
  const actual = request.nextUrl.searchParams.get("state");
  const code = request.nextUrl.searchParams.get("code");
  if (!expected || !actual || expected !== actual || !code) return fail("Gmail connection could not be verified. Try again.");
  let stage: "token" | "profile" | "save" = "token";
  try {
    const tokens = await exchangeAuthorizationCode(code, origin);
    stage = "profile";
    const email = await gmailProfileEmail(tokens.accessToken);
    stage = "save";
    await saveGmailConnection(email, tokens.refreshToken);
    const response = NextResponse.redirect(new URL("/?gmail_connected=1", origin));
    response.cookies.set("gmail-oauth-state", "", {
      path: "/api/gmail/callback",
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
    return response;
  } catch (error) {
    console.error("Gmail OAuth callback failed", {
      stage,
      errorType: error instanceof Error ? error.name : "Unknown",
      safeCode:
        error instanceof Error &&
        ((stage === "token" && /^Google OAuth failed \([a-z_]+\)\.$/.test(error.message)) ||
          (stage === "profile" && /^Gmail profile request failed \(HTTP \d+\)\.$/.test(error.message)))
          ? error.message
          : undefined,
    });
    if (stage === "token" && error instanceof Error && /^Google OAuth failed \([a-z_]+\)\.$/.test(error.message))
      return fail(error.message);
    if (stage === "profile" && error instanceof Error) {
      const status = error.message.match(/^Gmail profile request failed \(HTTP (\d+)\)\.$/)?.[1];
      if (status)
        return fail(`Gmail API returned HTTP ${status}. Enable Gmail API in this Google Cloud project, then connect again.`);
    }
    return fail(
      stage === "profile"
        ? "Google approved access, but the app could not read the Gmail profile. Check that the Gmail API is enabled."
        : stage === "save"
          ? "Google approved access, but the app could not save the Gmail connection. Check the database."
          : "Unable to connect Gmail. Check OAuth setup and try again.",
    );
  }
}
