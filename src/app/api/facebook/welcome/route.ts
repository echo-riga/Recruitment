import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { authenticated, sameOrigin } from "@/lib/auth";
import { configured } from "@/lib/facebook-pages";
import {
  checkWelcome,
  publishWelcome,
  ProfileError,
  verifyPageIdentity,
} from "@/lib/messenger-profile";

async function handle(req: Request) {
  const error = (message: string, status: number) =>
    Response.json({ error: message }, { status });
  if (!(await authenticated())) return error("Sign in required", 401);
  if (req.method === "POST" && !sameOrigin(req))
    return error("Invalid origin", 403);
  const kind = new URL(req.url).searchParams.get("page") ?? "facebook";
  if (kind !== "facebook" && kind !== "inquiry")
    return error("Invalid Facebook Page", 400);
  if (!configured(kind)) return error("Connect the Facebook Page first.", 503);
  try {
    const json = (status: Awaited<ReturnType<typeof checkWelcome>>) =>
      Response.json(status, {
        headers: { "Cache-Control": "private, no-store" },
      });
    if (req.method === "GET") {
      const id = await verifyPageIdentity(kind);
      const status = await checkWelcome(kind);
      return json({
        ...status,
        message: id
          ? "Page " + id + " verified. " + status.message
          : status.message,
      });
    }
    const [settings] = await getDb()
      .select()
      .from(appSettings)
      .where(eq(appSettings.id, "automation"));
    if (!settings?.value.enabled || !settings.value[kind])
      return error(
        "Enable Allow automations and Facebook Page automation first.",
        409,
      );
    await verifyPageIdentity(kind);
    return json(await publishWelcome(kind));
  } catch (e) {
    return error(
      e instanceof ProfileError
        ? e.message
        : "Could not confirm the Messenger welcome screen. Please try again.",
      502,
    );
  }
}
export { handle as GET, handle as POST };
