import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { authenticated } from "@/lib/auth";
import { configured } from "@/lib/facebook";
import { getDb } from "@/db";
import { clients, appSettings } from "@/db/schema";
import {
  clientSchema,
  automationSchema,
  defaultAutomation,
  reviewClientImport,
} from "@/lib/agency";
import {
  approveEmailApplication,
  disconnectGmail,
  gmailConfigured,
  gmailConnectionInfo,
  listEmailApplications,
  markEmailApplication,
} from "@/lib/gmail";
export async function GET() {
  if (!(await authenticated()))
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    const db = getDb();
    const [records, settings, connectedEmail, emailQueue] = await Promise.all([
      db.select().from(clients).orderBy(clients.name),
      db.select().from(appSettings).where(eq(appSettings.id, "automation")),
      gmailConnectionInfo(),
      listEmailApplications(),
    ]);
    return NextResponse.json(
      {
        clients: records,
        settings: settings[0]?.value ?? defaultAutomation,
        facebookConfigured: configured(),
        gmailConfigured: gmailConfigured(),
        gmailEmail: connectedEmail,
        emailApplications: emailQueue,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      {
        error:
          "Unable to load clients and settings. Check the database connection and migrations.",
      },
      { status: 503 },
    );
  }
}
const input = z.discriminatedUnion("type", [
  z.object({ type: z.literal("save-client"), client: clientSchema }),
  z.object({ type: z.literal("delete-client"), id: z.string().uuid() }),
  z.object({ type: z.literal("settings"), settings: automationSchema }),
  z.object({ type: z.literal("approve-email"), id: z.string().uuid() }),
  z.object({ type: z.literal("mark-email"), id: z.string().uuid(), status: z.enum(["spam", "review"]) }),
  z.object({ type: z.literal("disconnect-gmail") }),
  z.object({
    type: z.literal("import-clients"),
    rows: z.array(z.record(z.string(), z.string().max(5000))).max(2000),
  }),
]);
export async function POST(req: NextRequest) {
  if (!(await authenticated()))
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (req.headers.get("origin") !== req.nextUrl.origin)
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const body = input.parse(await req.json());
    const db = getDb();
    if (body.type === "approve-email") {
      const candidate = await approveEmailApplication(body.id);
      return NextResponse.json({ candidate });
    }
    if (body.type === "mark-email") {
      await markEmailApplication(body.id, body.status);
      return NextResponse.json({ ok: true });
    }
    if (body.type === "disconnect-gmail") {
      await disconnectGmail();
      return NextResponse.json({ ok: true });
    }
    if (body.type === "import-clients") {
      const existing = await db.select().from(clients);
      const review = reviewClientImport(body.rows, existing);
      const records = [
        ...new Map(
          review
            .filter((p) => p.action === "Add" || p.action === "Update")
            .map((p) => [p.client!.id, p.client!]),
        ).values(),
      ];
      const queries = records.map((client) =>
        db
          .insert(clients)
          .values(client)
          .onConflictDoUpdate({ target: clients.id, set: client }),
      );
      if (queries.length) await db.batch([queries[0], ...queries.slice(1)]);
      return NextResponse.json({
        clients: await db.select().from(clients),
        added: review.filter((p) => p.action === "Add").length,
        updated: review.filter((p) => p.action === "Update").length,
        skipped: review.filter(
          (p) => p.action !== "Add" && p.action !== "Update",
        ).length,
      });
    }
    if (body.type === "save-client") {
      const client = { ...body.client, updatedAt: new Date().toISOString() };
      await db
        .insert(clients)
        .values(client)
        .onConflictDoUpdate({ target: clients.id, set: client });
    } else if (body.type === "delete-client")
      await db.delete(clients).where(eq(clients.id, body.id));
    else
      await db
        .insert(appSettings)
        .values({ id: "automation", value: body.settings })
        .onConflictDoUpdate({
          target: appSettings.id,
          set: { value: body.settings },
        });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof z.ZodError
            ? "Please check the client information or settings."
            : "Unable to save changes. Please try again.",
      },
      { status: 400 },
    );
  }
}
