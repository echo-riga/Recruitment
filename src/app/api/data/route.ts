import {
  initialSource,
  recordOrigins,
  recordOrigin,
} from "@/lib/contact-queries";
import { NextRequest, NextResponse } from "next/server";
import { authenticated, sameOrigin } from "@/lib/auth";
import { getDb } from "@/db";
import { candidates, activities, resumes, contactRecords } from "@/db/schema";
import { resumeExtension } from "@/lib/resume";
import { candidateSchema, reviewImport, type Activity } from "@/lib/model";
import { z } from "zod";
import { desc, eq, getTableColumns, sql } from "drizzle-orm";
export async function GET() {
  if (!(await authenticated()))
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    const db = getDb();
    const [records, history, files] = await Promise.all([
      db
        .select({ ...getTableColumns(candidates), source: recordOrigin })
        .from(candidates)
        .leftJoin(contactRecords, eq(contactRecords.id, candidates.id))
        .leftJoin(
          recordOrigins(),
          sql`original.profile_id=${contactRecords.profileId}`,
        ),
      db
        .select()
        .from(activities)
        .orderBy(desc(activities.createdAt))
        .limit(250),
      db.select().from(resumes),
    ]);
    return NextResponse.json(
      {
        candidates: records,
        activities: history.map((a) => a.data),
        resumes: Object.fromEntries(
          files.map((f) => [f.candidateId, resumeExtension(f.pathname)]),
        ),
        storageReady: !!(
          process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID
        ),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      {
        error:
          "Unable to load database. Check the connection and run migrations.",
      },
      { status: 503 },
    );
  }
}
const input = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("import"),
    rows: z.array(z.record(z.string(), z.string().max(5000))).max(2000),
    title: z.string().max(255),
  }),
  z.object({ type: z.literal("save"), candidate: candidateSchema }),
  z.object({ type: z.literal("delete"), id: z.string().uuid() }),
  z.object({
    type: z.literal("filter"),
    criteria: z.string().max(2000),
    count: z.number().int().nonnegative(),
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
    const activity: Activity = {
      id: crypto.randomUUID(),
      kind:
        body.type === "delete"
          ? "Delete"
          : body.type === "filter"
            ? "Filter"
            : body.type === "save"
              ? "Update"
              : "Import",
      title:
        body.type === "delete"
          ? "Candidate deleted"
          : body.type === "import"
            ? body.title
            : body.type === "save"
              ? "Candidate updated"
              : "Filter applied",
      date: new Date().toISOString(),
      added: 0,
      updated: 0,
      skipped: 0,
      errors: [],
    };
    let records = [] as z.infer<typeof candidateSchema>[];
    if (body.type === "delete") {
      const [attached] = await db
        .select()
        .from(resumes)
        .where(eq(resumes.candidateId, body.id));
      if (attached)
        return NextResponse.json(
          { error: "Remove the résumé before deleting this candidate." },
          { status: 409 },
        );
      await db.batch([
        db.delete(candidates).where(eq(candidates.id, body.id)),
        db.insert(activities).values({ id: activity.id, data: activity }),
      ]);
      return NextResponse.json({ ok: true });
    }
    if (body.type === "import") {
      const existing = await db.select().from(candidates);
      const proposed = reviewImport(body.rows, existing as typeof records);
      records = proposed
        .filter((p) => p.action === "Add" || p.action === "Update")
        .map((p) => p.candidate!);
      activity.added = proposed.filter((p) => p.action === "Add").length;
      activity.updated = proposed.filter((p) => p.action === "Update").length;
      activity.skipped = proposed.length - records.length;
      activity.errors = proposed.flatMap((p) =>
        p.errors.map((e) => `Row ${p.row}: ${e}`),
      );
    }
    if (body.type === "save") {
      records = [{ ...body.candidate, updatedAt: new Date().toISOString() }];
      activity.updated = 1;
    }
    if (body.type === "filter") {
      activity.criteria = body.criteria;
      activity.count = body.count;
    }
    // Deduplicate repeated rows before a single atomic database batch.
    const unique = [...new Map(records.map((c) => [c.id, c])).values()];
    const queries = unique.map(({ source: _source, ...c }) =>
      db
        .insert(candidates)
        .values(c)
        .onConflictDoUpdate({ target: candidates.id, set: c }),
    );
    const source = body.type === "save" ? body.candidate.source : undefined;
    await db.batch([
      db.insert(activities).values({ id: activity.id, data: activity }),
      ...queries,
      ...(source && source !== "directory" && source !== "facebook"
        ? [db.execute(initialSource(unique[0].id, source))]
        : []),
    ]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof z.ZodError
            ? "Invalid candidate data. Check the required fields."
            : "Unable to save changes. Please retry.",
      },
      { status: 400 },
    );
  }
}
