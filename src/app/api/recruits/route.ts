import { threadPage } from "@/lib/facebook-pages";
import { pageLabels } from "@/lib/messenger-welcome";
import { applicationFields, missingFields } from "@/lib/recruitment-intake";
import { contactFields, missingContact } from "@/lib/quote-contact";
import type { Details } from "@/lib/messenger-extract";
import { facebookProfile, messengerDestination } from "@/lib/facebook-profile";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  candidates,
  messengerThreads,
  recruitInquiries as inquiries,
} from "@/db/schema";
import { authenticated, sameOrigin } from "@/lib/auth";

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
        .select({ sender: inquiries.sender, threadId: inquiries.threadId })
        .from(inquiries)
        .where(
          and(
            eq(inquiries.id, id.data),
            eq(inquiries.channel, "facebook"),
            isNull(inquiries.reviewedAt),
          ),
        );
      if (!item) return jsonError();
      const kind = threadPage(item.threadId);
      if (!kind) return jsonError();
      return new Response(null, {
        status: 302,
        headers: {
          Location: await messengerDestination(item.sender, kind),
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
    const scope = sql`case when ${inquiries.channel}='facebook' then ${inquiries.threadId} else ${inquiries.sender} end`;
    const [totals] = await db
      .select({
        unseen: sql<boolean>`coalesce(bool_or(${inquiries.seenAt} is null), false)`,
        candidate: sql<number>`count(*) filter (where ${inquiries.category}='candidate')::int`,
        client: sql<number>`count(*) filter (where ${inquiries.category}='client')::int`,
        general: sql<number>`count(distinct (${inquiries.channel}, ${scope})) filter (where ${inquiries.category}='general')::int`,
      })
      .from(inquiries)
      .where(pending);
    const { unseen, ...counts } = totals;
    const summary = {
      counts,
      unseen,
      count: counts.candidate + counts.client + counts.general,
    };
    if (view === "count") return json(summary);
    const tab = z
      .enum(["candidate", "client", "general"])
      .safeParse(params.get("tab") ?? "candidate");
    if (!tab.success)
      return Response.json({ error: "Invalid category." }, { status: 400 });
    const category = tab.data;
    // Group Facebook by Page thread and Gmail by sender. Keep distinct applications and quote requests.
    const group =
      category === "general" ? [inquiries.channel, scope] : [inquiries.id];
    const latest = db
      .selectDistinctOn(group)
      .from(inquiries)
      .where(and(pending, eq(inquiries.category, category)))
      .orderBy(...group, desc(inquiries.receivedAt), desc(inquiries.id))
      .as("latest");
    const candidateKey =
      category === "candidate"
        ? latest.candidateId
        : messengerThreads.candidateId;
    const rows = await db
      .select({
        id: latest.id,
        version: latest.messageId,
        channel: latest.channel,
        threadId: latest.threadId,
        sender: latest.sender,
        message: latest.message,
        subject: latest.subject,
        seenAt: latest.seenAt,
        receivedAt: latest.receivedAt,
        contact: latest.contact,
        draft: sql<Details | null>`${messengerThreads.state}->'draft'`,
        candidate: {
          firstName: candidates.firstName,
          lastName: candidates.lastName,
          birthDate: candidates.birthDate,
          email: candidates.email,
          phone: candidates.phone,
          residence: candidates.residence,
          employment: candidates.employment,
          degree: candidates.degree,
        },
      })
      .from(latest)
      .leftJoin(messengerThreads, eq(latest.threadId, messengerThreads.id))
      .leftJoin(candidates, eq(candidates.id, candidateKey))
      .orderBy(desc(latest.receivedAt), desc(latest.id))
      .limit(pageSize)
      .offset(page.data * pageSize);
    const items = await Promise.all(
      rows.map(async (row) => {
        const kind =
          row.channel === "facebook" ? threadPage(row.threadId) : undefined;
        const profile = kind
          ? await facebookProfile(row.sender, kind)
          : undefined;
        const person: Details = row.candidate ?? row.draft ?? {};
        const applicant = [person.firstName, person.lastName]
          .filter(Boolean)
          .join(" ");
        const contact = row.contact ?? {};
        const name =
          (category === "client" ? contact.name : applicant) ||
          profile?.name ||
          row.sender ||
          "Name pending";
        const missing =
          category === "candidate"
            ? missingFields(person).map((key) => applicationFields[key])
            : category === "client"
              ? missingContact(contact).map((key) => contactFields[key])
              : undefined;
        const fields =
          category === "candidate"
            ? Object.entries(applicationFields).map(([key, label]) => [
                label,
                key === "firstName" ? applicant : person[key as keyof Details],
              ])
            : category === "client"
              ? Object.entries(contactFields).map(([key, label]) => [
                  label,
                  contact[key as keyof typeof contact],
                ])
              : [];
        return {
          id: row.id,
          version: row.version,
          channel: row.channel,
          pageLabel: kind ? pageLabels[kind] : undefined,
          receivedAt: row.receivedAt,
          name:
            row.channel === "facebook" && name === row.sender
              ? "Facebook user " + row.sender
              : name,
          photo: profile?.photo,
          seen: !!row.seenAt,
          missing,
          fields: fields.filter(([, value]) => !!value),
          message:
            category === "candidate"
              ? row.candidate
                ? "Application submitted"
                : missing?.length
                  ? "Application in progress"
                  : "Application needs manual review"
              : row.message.trim() ||
                row.subject.trim() ||
                (category === "client" ? "Quote request" : "General inquiry"),
        };
      }),
    );
    return json({
      ...summary,
      items,
      more: (page.data + 1) * pageSize < counts[category],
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
  version: z.string().min(1),
  action: z.enum(["seen", "reviewed"]),
});

export async function PATCH(req: Request) {
  if (!(await authenticated()))
    return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!sameOrigin(req))
    return Response.json({ error: "Invalid origin." }, { status: 403 });

  const input = change.safeParse(await req.json().catch(() => null));
  if (!input.success)
    return Response.json({ error: "Invalid review action." }, { status: 400 });
  try {
    const { id, action, version } = input.data;
    // Clear only messages through the row the reviewer actually saw.
    const result = await getDb().execute(sql`
      update ${inquiries} as pending
      set seen_at=coalesce(pending.seen_at,now())
        ${action === "reviewed" ? sql`, reviewed_at=now()` : sql``}
      from ${inquiries} as shown
      where shown.id=${id} and shown.message_id=${version} and pending.reviewed_at is null
        and pending.category=shown.category
        and (shown.category='general' or pending.id=shown.id)
        and (shown.channel<>'facebook' or pending.thread_id=shown.thread_id)
        and pending.channel=shown.channel and pending.sender=shown.sender
        and (pending.received_at,pending.id) <= (shown.received_at,shown.id)
    `);
    return result.rowCount
      ? json({ ok: true })
      : Response.json(
          { error: "The review changed. Refresh to see the latest details." },
          { status: 404 },
        );
  } catch {
    return Response.json(
      { error: "Unable to update the inquiry." },
      { status: 503 },
    );
  }
}
