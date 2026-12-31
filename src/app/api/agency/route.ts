import {
  initialSource,
  recordOrigins,
  recordOrigin,
} from "@/lib/contact-queries";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq, getTableColumns, sql } from "drizzle-orm";
import { authenticated, gmailConfigured, sameOrigin } from "@/lib/auth";
import { configured } from "@/lib/facebook-pages";
import { pollConfigured } from "@/lib/gmail-poll";
import { getDb } from "@/db";
import { clients, appSettings, contactRecords } from "@/db/schema";
import {
  clientSchema,
  automationSchema,
  defaultAutomation,
  reviewClientImport,
} from "@/lib/agency";
export async function GET() {
  if (!(await authenticated()))
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    const db = getDb();
    const [records, settings] = await Promise.all([
      db
        .select({ ...getTableColumns(clients), source: recordOrigin })
        .from(clients)
        .leftJoin(contactRecords, eq(contactRecords.id, clients.id))
        .leftJoin(
          recordOrigins(),
          sql`original.profile_id=${contactRecords.profileId}`,
        )
        .orderBy(clients.name),
      db.select().from(appSettings).where(eq(appSettings.id, "automation")),
    ]);
    return NextResponse.json(
      {
        clients: records,
        settings: settings[0]?.value ?? defaultAutomation,
        facebookConfigured: configured(),
        inquiryConfigured: configured("inquiry"),
        gmailConfigured: gmailConfigured(),
        pollConfigured: pollConfigured(),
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
  z.object({
    type: z.literal("import-clients"),
    rows: z.array(z.record(z.string(), z.string().max(5000))).max(2000),
  }),
]);
export async function POST(req: NextRequest) {
  if (!(await authenticated()))
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (!sameOrigin(req))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const body = input.parse(await req.json());
    const db = getDb();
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
        clients: await db
          .select({ ...getTableColumns(clients), source: recordOrigin })
          .from(clients)
          .leftJoin(contactRecords, eq(contactRecords.id, clients.id))
          .leftJoin(
            recordOrigins(),
            sql`original.profile_id=${contactRecords.profileId}`,
          ),
        added: review.filter((p) => p.action === "Add").length,
        updated: review.filter((p) => p.action === "Update").length,
        skipped: review.filter(
          (p) => p.action !== "Add" && p.action !== "Update",
        ).length,
      });
    }
    if (body.type === "save-client") {
      const { source, ...client } = {
        ...body.client,
        updatedAt: new Date().toISOString(),
      };
      const write = db
        .insert(clients)
        .values(client)
        .onConflictDoUpdate({ target: clients.id, set: client });
      if (source && source !== "directory" && source !== "facebook")
        await db.batch([write, db.execute(initialSource(client.id, source))]);
      else await write;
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
