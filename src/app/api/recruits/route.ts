import { hireFields, inquiryFields, missingLabels } from "@/lib/facebook-forms";
import { del } from "@vercel/blob";
import { reviewAction, transferReview } from "@/lib/review-actions";
import { periods, startOfPeriod } from "@/lib/dashboard";
import {
  demoPage,
  demoPages,
  pageCredentials,
  threadPage,
} from "@/lib/facebook-pages";
import { pageLabels } from "@/lib/messenger-welcome";
import { applicationFields, missingFields } from "@/lib/recruitment-intake";
import { contactFields, missingContact } from "@/lib/quote-contact";
import type { Details } from "@/lib/messenger-extract";
import { facebookProfile, messengerDestination } from "@/lib/facebook-profile";
import { reviewDestination } from "@/lib/review-destination";
import { gmailMailboxProfile } from "@/lib/gmail-poll";
import { and, asc, desc, eq, getTableColumns, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  candidates,
  messengerThreads,
  recruitInquiries as inquiries,
} from "@/db/schema";
import { authenticated, sameOrigin } from "@/lib/auth";

const defaultSize = 25;
const pageNumber = z.coerce.number().int().min(0).max(100000);
const json = (body: unknown) =>
  Response.json(body, { headers: { "Cache-Control": "no-store" } });

const jsonError = () =>
  Response.json(
    { error: "This Messenger inquiry is unavailable." },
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
    if (view === "mailbox") return json(await gmailMailboxProfile());
    const db = getDb();
    if (view === "messenger") {
      const id = z.string().uuid().safeParse(params.get("id"));
      if (!id.success) return jsonError();
      const [item] = await db
        .select({ sender: inquiries.sender, threadId: inquiries.threadId })
        .from(inquiries)
        .where(
          and(eq(inquiries.id, id.data), eq(inquiries.channel, "facebook")),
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
      const pageSize = defaultSize;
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
    const mails = params.get("folder") === "mails";
    const pending = isNull(inquiries.reviewedAt);
    const scope = sql`case when ${inquiries.channel}='facebook' then ${inquiries.threadId} when ${inquiries.channel}='website' then ${inquiries.id}::text else ${inquiries.sender} end`;
    const [counts] = await db
      .select({
        candidate: sql<number>`count(*) filter (where ${inquiries.channel}<>'website' and ${inquiries.category}='candidate')::int`,
        client: sql<number>`count(*) filter (where ${inquiries.channel}<>'website' and ${inquiries.category}='client')::int`,
        mailCount: sql<number>`count(*) filter (where ${inquiries.channel}='website')::int`,
        general: sql<number>`count(distinct (${inquiries.channel}, ${scope})) filter (where ${inquiries.channel}<>'website' and ${inquiries.category}='general')::int`,
      })
      .from(inquiries)
      .where(pending);
    const count =
      counts.candidate + counts.client + counts.general + counts.mailCount;
    const summary = {
      counts,
      count,
      mailCount: counts.mailCount,
      unseen: count > 0,
    };
    if (view === "count") return json(summary);
    const tab = z
      .enum(["all", "candidate", "client", "general"])
      .safeParse(params.get("tab") ?? "all");
    if (!tab.success)
      return Response.json({ error: "Invalid category." }, { status: 400 });
    const category = tab.data;
    // Group Facebook by Page thread and Gmail by sender. Each website form stands alone.
    const filters = z
      .object({
        source: z
          .enum(["website", "gmail", "facebook", "hire", "inquire"])
          .optional(),
        size: z.enum(["10", "25", "50"]).optional(),
        q: z.string().trim().max(200).optional(),
        status: z.enum(["waiting", "reviewed", "progress"]).optional(),
        period: z
          .enum(
            Object.keys(periods) as [
              keyof typeof periods,
              ...(keyof typeof periods)[],
            ],
          )
          .default("all"),
        date: z.iso.date().optional(),
      })
      .safeParse(Object.fromEntries(params));
    if (!filters.success)
      return Response.json(
        { error: "Invalid inbox filters." },
        { status: 400 },
      );
    const start = startOfPeriod(filters.data.period);
    const { source, status, date, q, size } = filters.data;
    const pageSize = size ? Number(size) : defaultSize;
    const pageKind =
      source === "hire"
        ? "facebook"
        : source === "inquire"
          ? "inquiry"
          : undefined;
    const channel =
      source === "hire" || source === "inquire" ? "facebook" : source;
    const pageId = pageKind ? (pageCredentials(pageKind)?.id ?? null) : null;
    const group = [
      inquiries.category,
      inquiries.channel,
      sql`case when ${inquiries.category}='general' then ${scope} else ${inquiries.id}::text end`,
    ];
    const latest = db
      .selectDistinctOn(group, {
        ...getTableColumns(inquiries),
        // A delayed message can be pending even when the newest one was reviewed.
        reviewed:
          sql<boolean>`bool_and(${inquiries.reviewedAt} is not null) over (partition by ${sql.join(group, sql`, `)})`.as(
            "reviewed",
          ),
      })
      .from(inquiries)
      .where(
        and(
          mails ? eq(inquiries.channel, "website") : undefined,
          category === "all" ? undefined : eq(inquiries.category, category),
          channel ? eq(inquiries.channel, channel) : undefined,
          pageKind
            ? sql`split_part(${inquiries.threadId},':',1) in (${pageId}, ${demoPages[pageKind]})`
            : undefined,
        ),
      )
      .orderBy(...group, desc(inquiries.receivedAt), desc(inquiries.id))
      .as("latest");
    const candidateKey = sql`case when ${latest.category}='candidate' then ${latest.candidateId} else ${messengerThreads.candidateId} end`;
    const rows = await db
      .select({
        total: sql<number>`count(*) over()::int`,
        id: latest.id,
        category: latest.category,
        version: latest.messageId,
        channel: latest.channel,
        threadId: latest.threadId,
        sender: latest.sender,
        message: latest.message,
        subject: latest.subject,
        reviewed: latest.reviewed,
        receivedAt: latest.receivedAt,
        contact: latest.contact,
        linkedCandidate: latest.candidateId,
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
      .where(
        and(
          start ? sql`${latest.receivedAt}>=${start}::timestamptz` : undefined,
          q
            ? sql`strpos(lower(concat_ws(' ',${latest.sender},${latest.subject},${latest.message},
          ${latest.contact}->>'reviewNotes',${latest.contact}->>'name',${latest.contact}->>'email',${latest.contact}->>'phone',
          ${candidates.firstName},${candidates.lastName},${candidates.email},${candidates.phone},
          case when ${latest.category}='candidate' and ${latest.candidateId} is null then
          concat_ws(' ',${messengerThreads.state}->'draft'->>'firstName',${messengerThreads.state}->'draft'->>'lastName',
          ${messengerThreads.state}->'draft'->>'email',${messengerThreads.state}->'draft'->>'phone') end)),lower(${q}))>0`
            : undefined,
          status ? eq(latest.reviewed, status === "reviewed") : undefined,
          status === "progress"
            ? sql`${latest.category}='candidate' and ${latest.channel}<>'website' and ${latest.candidateId} is null and ${latest.contact}->'application' is null and jsonb_typeof(${messengerThreads.state}->'draft')='object'`
            : undefined,
          date
            ? sql`(${latest.receivedAt} at time zone 'Asia/Manila')::date = ${date}::date`
            : undefined,
        ),
      )
      .orderBy(asc(latest.reviewed), desc(latest.receivedAt), desc(latest.id))
      .limit(pageSize + 1)
      .offset(page.data * pageSize);
    const items = await Promise.all(
      rows.slice(0, pageSize).map(async (row) => {
        const category = row.category;
        const demo =
          row.version === "demo-preview-" + row.id &&
          row.sender.endsWith("@preview.invalid");
        const kind =
          row.channel === "facebook"
            ? demo
              ? demoPage(row.threadId)
              : threadPage(row.threadId)
            : undefined;
        const [profile, destination] = await Promise.all([
          kind && !demo ? facebookProfile(row.sender, kind) : undefined,
          demo ? undefined : reviewDestination(row),
        ]);
        const person: Details =
          row.contact?.application ??
          row.candidate ??
          (category === "candidate" ? row.draft : undefined) ??
          {};
        const applicant = [person.firstName, person.lastName]
          .filter(Boolean)
          .join(" ");
        const contact = row.contact ?? {};
        const website = row.channel === "website";
        const name =
          (category === "client" || website || demo
            ? contact.name
            : applicant) ||
          profile?.name ||
          row.sender ||
          "Name pending";
        const facebookFields =
          row.channel !== "facebook"
            ? undefined
            : category === "candidate" &&
                (person.university ||
                  (row.draft && !row.contact?.application && !row.candidate))
              ? hireFields(person)
              : category === "client" && contact.plan
                ? inquiryFields(contact)
                : undefined;
        const missing = facebookFields
          ? missingLabels(facebookFields)
          : website
            ? undefined
            : category === "candidate"
              ? missingFields(person).map((key) => applicationFields[key])
              : category === "client"
                ? missingContact(contact).map((key) => contactFields[key])
                : undefined;
        // The portfolio's legacy payload uses name for the displayed subject.
        const subject = website
          ? row.subject.trim() || contact.name || "(No subject)"
          : row.subject;
        const fields = facebookFields
          ? Object.entries(facebookFields)
          : website
            ? [["Phone number", contact.phone]]
            : category === "candidate"
              ? Object.entries(applicationFields).map(([key, label]) => [
                  label,
                  key === "firstName"
                    ? applicant
                    : person[key as keyof Details],
                ])
              : category === "client"
                ? Object.entries(contactFields).map(([key, label]) => [
                    label,
                    contact[key as keyof typeof contact],
                  ])
                : [];
        return {
          notes: contact.reviewNotes ?? "",
          addedTo:
            contact.addedTo ?? (row.linkedCandidate ? "candidate" : undefined),
          hasCv: !!contact.cvPath,
          prefill: {
            ...(category === "candidate"
              ? {
                  firstName: person.firstName,
                  lastName: person.lastName,
                  birthDate: person.birthDate,
                  degree: person.degree,
                  age: person.age,
                  employment: person.employment,
                  notes: [
                    person.university &&
                      "University/College: " + person.university,
                    person.notes,
                  ]
                    .filter(Boolean)
                    .join("\n"),
                }
              : {}),
            name: contact.name || applicant || profile?.name || "",
            email:
              contact.email ||
              person.email ||
              (row.channel === "gmail" ? row.sender : ""),
            phone: contact.phone || person.phone || "",
            address: contact.address || person.residence || "",
          },
          id: row.id,
          version: row.version,
          category: website ? "general" : category,
          subject,
          sender: row.sender,
          channel: row.channel,
          pageKind: kind,
          pageLabel: kind ? pageLabels[kind] : undefined,
          destination,
          receivedAt: row.receivedAt,
          name:
            row.channel === "facebook" && name === row.sender
              ? "Facebook user " + row.sender
              : name,
          photo: profile?.photo,
          reviewed: row.reviewed,
          inProgress:
            category === "candidate" &&
            !website &&
            !row.candidate &&
            !contact.application &&
            !!row.draft,
          missing,
          fields: fields.filter(([, value]) => !!value),
          message: website
            ? row.message
            : category === "candidate"
              ? row.candidate || contact.application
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
      total: rows[0]?.total ?? 0,
      more: rows.length > pageSize,
    });
  } catch {
    return Response.json(
      { error: "Unable to load the list. Please try again." },
      { status: 503 },
    );
  }
}

export async function PATCH(req: Request) {
  if (!(await authenticated()))
    return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!sameOrigin(req))
    return Response.json({ error: "Invalid origin." }, { status: 403 });

  const input = reviewAction.safeParse(await req.json().catch(() => null));
  if (!input.success)
    return Response.json({ error: "Invalid review action." }, { status: 400 });
  try {
    const { id, action, version } = input.data;
    // General inquiries represent a group. Never touch a later message, a
    // different Page or another application/quote from the same person.
    const scope = sql`
      where shown.id=${id} and shown.message_id=${version}
        and entry.category=shown.category
        and ((shown.category='general' and shown.channel<>'website') or entry.id=shown.id)
        and (shown.channel<>'facebook' or entry.thread_id=shown.thread_id)
        and entry.channel=shown.channel and entry.sender=shown.sender
        and (entry.received_at,entry.id) <= (shown.received_at,shown.id)
    `;
    const inputData = input.data;
    if (inputData.action === "notes") {
      const saved = await getDb().execute(
        sql`update recruit_inquiries set contact=coalesce(contact,'{}'::jsonb)||jsonb_build_object('reviewNotes',${inputData.notes}::text) where id=${id} and message_id=${version} and coalesce(contact->>'reviewNotes','')=${inputData.previous}`,
      );
      return saved.rowCount
        ? json({ ok: true })
        : Response.json(
            { error: "Notes changed. Refresh before saving." },
            { status: 409 },
          );
    }
    if (inputData.action === "candidate" || inputData.action === "client") {
      return (await transferReview(inputData, scope))
        ? json({ ok: true })
        : Response.json(
            {
              error:
                "Already added, matching email, or changed review. Check the existing record and refresh.",
            },
            { status: 409 },
          );
    }
    const result = await getDb().execute(
      action === "delete"
        ? sql`delete from ${inquiries} as entry using ${inquiries} as shown ${scope} returning case when entry.category='candidate' and entry.contact->>'addedTo' is null then entry.contact->>'cvPath' end as attachment`
        : sql`update ${inquiries} as entry
          set seen_at=coalesce(entry.seen_at,now()), reviewed_at=now()
          from ${inquiries} as shown ${scope} and entry.reviewed_at is null`,
    );
    if (action === "delete") {
      for (const row of result.rows) {
        if (typeof row.attachment === "string")
          await del(row.attachment).catch(() =>
            console.warn("Unable to remove review attachment", id),
          );
      }
    }
    return result.rowCount
      ? json({ ok: true })
      : Response.json(
          { error: "The review changed. Refresh to see the latest details." },
          { status: 404 },
        );
  } catch (e) {
    if (e instanceof z.ZodError)
      return Response.json(
        { error: "Check the name, contact details and notes." },
        { status: 400 },
      );
    return Response.json(
      { error: "Unable to update the inquiry." },
      { status: 503 },
    );
  }
}
