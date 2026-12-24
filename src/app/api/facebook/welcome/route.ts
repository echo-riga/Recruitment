import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { authenticated, sameOrigin } from "@/lib/auth";
import { configured } from "@/lib/facebook";
import { publishWelcome, ProfileError } from "@/lib/messenger-profile";

export async function POST(req: Request) {
  const error = (message: string, status: number) =>
    Response.json({ error: message }, { status });
  if (!(await authenticated())) return error("Sign in required", 401);
  if (!sameOrigin(req)) return error("Invalid origin", 403);
  if (!configured()) return error("Connect the Facebook Page first.", 503);
  try {
    const [settings] = await getDb()
      .select()
      .from(appSettings)
      .where(eq(appSettings.id, "automation"));
    if (!settings?.value.enabled || !settings.value.facebook)
      return error(
        "Enable Allow automations and Facebook Page automation first.",
        409,
      );
    await publishWelcome();
    return Response.json({ ok: true });
  } catch (e) {
    return error(
      e instanceof ProfileError
        ? e.message
        : "Could not confirm the Messenger welcome screen. Please try again.",
      502,
    );
  }
}
