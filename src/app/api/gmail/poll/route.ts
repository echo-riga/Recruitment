import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { authenticated, sameOrigin } from "@/lib/auth";
import {
  issueTesterLink,
  pollConfigured,
  runGmailPoll,
  testerEmail,
  testerIdentity,
} from "@/lib/gmail-poll";

export const maxDuration = 60;

export async function POST(req: Request) {
  const json = (data: unknown, status = 200) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  const error = (message: string, status: number) =>
    json({ error: message }, status);
  if (!sameOrigin(req)) return error("Invalid origin.", 403);
  const auth = req.headers.get("authorization");
  const tester = auth !== null;
  const sender =
    tester && auth.startsWith("Bearer ")
      ? await testerIdentity(auth.slice(7))
      : null;
  if (tester ? !sender : !(await authenticated()))
    return error(
      tester
        ? "This tester link is invalid or expired. Ask for a new link."
        : "Sign in required.",
      401,
    );
  const body = await req.json().catch(() => null);
  if (body?.action === "info" && tester) return json({ sender });
  if (body?.action === "invite" && tester)
    return error("Administrator access required.", 403);
  if (body?.action !== "invite" && body?.action !== "poll")
    return error("Invalid action.", 400);
  if (!pollConfigured())
    return error("Connect the Apps Script web app first.", 503);
  try {
    const [config] = await getDb()
      .select()
      .from(appSettings)
      .where(eq(appSettings.id, "automation"));
    if (!config?.value.enabled || !config.value.gmail)
      return error("Gmail automation is paused.", 409);
    if (body.action === "invite") {
      const email = testerEmail.safeParse(body.email);
      if (!email.success)
        return error("Enter the tester’s sending email address.", 400);
      return json({ token: await issueTesterLink(email.data) });
    }
    // The scope is derived exclusively from the administrator session or signed link.
    const result = await runGmailPoll(sender);
    switch (result.status) {
      case "busy":
        return error(
          "A poll is already running or just finished. Try again in a few seconds.",
          429,
        );
      case "disabled":
        return error("Gmail automation is paused.", 409);
      case "denied":
        return error(
          "Apps Script rejected the poll. Check the shared secret.",
          502,
        );
      case "install":
        return error("Run install in Apps Script first.", 503);
      case "failed":
        return error(
          "Poll incomplete. Check Gmail Sent and Apps Script executions.",
          502,
        );
      case "ok":
        return json(result);
    }
  } catch {
    return error(
      "Could not confirm the poll. Check Gmail Sent and the Apps Script deployment before retrying.",
      502,
    );
  }
}
