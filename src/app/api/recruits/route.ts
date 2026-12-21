import { facebookProfile, messengerDestination } from "@/lib/facebook-profile";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  candidates,
  messengerThreads,
  recruitInquiries as inquiries,
} from "@/db/schema";
import { authenticated } from "@/lib/auth";

const pageSize = 25;
const pageNumber = z.coerce.number().int().min(0).max(100000);
const json = (body: unknown) =>
  Response.json(body, { headers: { "Cache-Control": "no-store" } });

const jsonError = () =>
  Response.json(
    { error: "This Messenger inquiry is no longer waiting." },
    { status: 404 },
  );

export async function GET(req: Request) {
  if (!(await authenticated()))
    return Response.json({ error: "Sign in required." }, { status: 401 });

  const params = new URL(req.url).searchParams;
  const page = pageNumber.safeParse(params.get("page") ?? 0);
  if (!page.success)
    return Response.json({ error: "Invalid page." }, { status: 400 });
  const view = params.get("view");
  try {
    const db = getDb();
    if (view === "messenger") {
      const id = z.string().uuid().safeParse(params.get("id"));
      if (!id.success) return jsonError();
      const [item] = await db
        .select({ sender: inquiries.sender })
        .from(inquiries)
        .where(
          and(
            eq(inquiries.id, id.data),
            eq(inquiries.channel, "facebook"),
            isNull(inquiries.reviewedAt),
          ),
        );
      if (!item) return jsonError();
      return new Response(null, {
        status: 302,
        headers: {
          Location: await messengerDestination(item.sender),
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      });
    }
    if (view === "drafts") {
      const drafts = await db
        .select({
          id: messengerThreads.id,
          state: messengerThreads.state,
          updatedAt: messengerThreads.updatedAt,
        })
        .from(messengerThreads)
        .where(
          and(
            isNull(messengerThreads.candidateId),
            sql`jsonb_typeof(${messengerThreads.state}->'draft') = 'object' and ${messengerThreads.state} ? 'consentAt' and ${messengerThreads.state}->>'stage' in ('intake', 'review', 'edit', 'paused', 'menu', 'client')`,
          ),
        )
        .orderBy(desc(messengerThreads.updatedAt), asc(messengerThreads.id))
        .limit(pageSize + 1)
        .offset(page.data * pageSize);
      return json({
        drafts: drafts.slice(0, pageSize).map(({ id, state, updatedAt }) => ({
          id,
          channel: id.startsWith("gmail:") ? "gmail" : "facebook",
          stage: state.stage,
          details: state.draft,
          hasCv: !!state.cvPath,
          updatedAt,
        })),
        more: drafts.length > pageSize,
      });
    }
    const pending = isNull(inquiries.reviewedAt);
    if (view === "count") {
      const [row] = await db
        .select({
          unseen: sql<boolean>`coalesce(bool_or(${inquiries.seenAt} is null), false)`,
          count: sql<number>`count(distinct (${inquiries.channel}, ${inquiries.sender}))::int`,
        })
        .from(inquiries)
        .where(pending);
      return json(row);
    }

    // Group before pagination. The same sender can have several email threads.
    const latest = db
      .selectDistinctOn([inquiries.channel, inquiries.sender])
      .from(inquiries)
      .where(pending)
      .orderBy(
        inquiries.channel,
        inquiries.sender,
        desc(inquiries.receivedAt),
        desc(inquiries.id),
      )
      .as("latest");
    const rows = await db
      .select({
        id: latest.id,
        channel: latest.channel,
        sender: latest.sender,
        message: latest.message,
        subject: latest.subject,
        seenAt: latest.seenAt,
        name: sql<string>`concat_ws(' ', coalesce(${candidates.firstName},${messengerThreads.state}->'draft'->>'firstName'),coalesce(${candidates.lastName},${messengerThreads.state}->'draft'->>'lastName'))`,
        unseen: sql<boolean>`bool_or(${latest.seenAt} is null) over()`,
        count: sql<number>`count(*) over()::int`,
      })
      .from(latest)
      .leftJoin(messengerThreads, eq(latest.threadId, messengerThreads.id))
      .leftJoin(candidates, eq(candidates.id, messengerThreads.candidateId))
      .orderBy(desc(latest.receivedAt), desc(latest.id))
      .limit(pageSize)
      .offset(page.data * pageSize);

    const items = await Promise.all(
      rows.map(async (row) => {
        const profile =
          row.channel === "facebook"
            ? await facebookProfile(row.sender)
            : undefined;
        return {
          id: row.id,
          channel: row.channel,
          name:
            profile?.name ||
            row.name.trim() ||
            (row.channel === "gmail"
              ? row.sender
              : "Facebook user " + row.sender),
          photo: profile?.photo,
          message:
            row.message.trim() || row.subject.trim() || "General inquiry",
          seen: !!row.seenAt,
        };
      }),
    );
    return json({
      count: rows[0]?.count ?? 0,
      unseen: rows[0]?.unseen ?? false,
      items,
      more: (page.data + 1) * pageSize < (rows[0]?.count ?? 0),
    });
  } catch {
    return Response.json(
      { error: "Unable to load the list. Please try again." },
      { status: 503 },
    );
  }
}

const change = z.object({
  id: z.string().uuid(),
  action: z.enum(["seen", "reviewed"]),
});

export async function PATCH(req: Request) {
  if (!(await authenticated()))
    return Response.json({ error: "Sign in required." }, { status: 401 });
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return Response.json({ error: "Invalid origin." }, { status: 403 });

  const input = change.safeParse(await req.json().catch(() => null));
  if (!input.success)
    return Response.json({ error: "Invalid review action." }, { status: 400 });
  try {
    const { id, action } = input.data;
    // Clear only messages through the row the reviewer actually saw.
    const result = await getDb().execute(sql`
      update ${inquiries} as pending
      set seen_at=coalesce(pending.seen_at,now())
        ${action === "reviewed" ? sql`, reviewed_at=now()` : sql``}
      from ${inquiries} as shown
      where shown.id=${id} and pending.reviewed_at is null
        and pending.channel=shown.channel and pending.sender=shown.sender
        and (pending.received_at,pending.id) <= (shown.received_at,shown.id)
    `);
    return result.rowCount
      ? json({ ok: true })
      : Response.json(
          { error: "This inquiry is no longer waiting." },
          { status: 404 },
        );
  } catch {
    return Response.json(
      { error: "Unable to update the inquiry." },
      { status: 503 },
    );
  }
}
