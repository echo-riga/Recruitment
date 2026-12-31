import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { NeonDatabase } from "drizzle-orm/neon-serverless";
import { recruitInquiries as reviews } from "@/db/schema";
import type { Thread } from "./messenger";
import type { IntakeResult } from "./recruitment-intake";

type Transaction = Parameters<Parameters<NeonDatabase["transaction"]>[0]>[0];
type Event = Pick<
  typeof reviews.$inferInsert,
  | "channel"
  | "sender"
  | "threadId"
  | "messageId"
  | "subject"
  | "message"
  | "receivedAt"
>;

// A submission is a private snapshot until staff explicitly create a record.
export async function latestSubmission(tx: Transaction, threadId: string) {
  const [row] = await tx
    .select({ contact: reviews.contact })
    .from(reviews)
    .where(
      and(
        eq(reviews.threadId, threadId),
        eq(reviews.category, "candidate"),
        sql`${reviews.contact}->'application' is not null`,
      ),
    )
    .orderBy(desc(reviews.receivedAt))
    .limit(1);
  const candidate = row?.contact?.application;
  return candidate ? { candidate, cv: row.contact?.cvPath ?? null } : undefined;
}
// Called under the channel's thread lock, without writing to either official list.
export async function saveReview(
  tx: Transaction,
  before: Thread | undefined,
  result: IntakeResult,
  event: Event,
) {
  const quote = result.quoteUpdate;
  if (quote) {
    const fields = {
      messageId: event.messageId,
      message: quote.question,
      contact: quote.details,
      receivedAt: event.receivedAt ?? new Date(),
      seenAt: null,
      reviewedAt: null,
    };
    await tx
      .insert(reviews)
      .values({ ...event, ...fields, id: quote.id, category: "client" })
      .onConflictDoUpdate({
        target: reviews.id,
        set: {
          ...fields,
          contact: sql`coalesce(${reviews.contact},'{}'::jsonb) || excluded.contact`,
        },
      });
    return;
  }
  if (result.inquiry) {
    // General conversations display only their latest message. Carry staff notes forward.
    const [last] = await tx
      .select({ notes: sql<string | null>`${reviews.contact}->>'reviewNotes'` })
      .from(reviews)
      .where(
        and(
          eq(reviews.category, "general"),
          eq(reviews.channel, event.channel),
          eq(reviews.sender, event.sender),
          event.channel === "facebook"
            ? eq(reviews.threadId, event.threadId)
            : undefined,
        ),
      )
      .orderBy(desc(reviews.receivedAt), desc(reviews.id))
      .limit(1);
    await tx
      .insert(reviews)
      .values({
        ...event,
        category: "general",
        contact: last?.notes ? { reviewNotes: last.notes } : undefined,
        message: result.inquiryMessage || event.message,
      })
      .onConflictDoNothing();
    return;
  }
  const draft = result.state.consentAt ? result.state.draft : undefined;
  const previous = before?.consentAt ? before.draft : undefined;
  if (
    !result.candidate &&
    JSON.stringify(draft) === JSON.stringify(previous) &&
    (!draft || result.state.cvPath === before?.cvPath)
  )
    return;
  const openDraft = and(
    eq(reviews.threadId, event.threadId),
    eq(reviews.category, "candidate"),
    isNull(reviews.candidateId),
    sql`${reviews.contact}->'application' is null and ${reviews.contact}->'addedTo' is null`,
  );
  if (!draft && !result.candidate) {
    // Cancellation or restart removes only the discarded draft's notification.
    if (previous) await tx.delete(reviews).where(openDraft);
    return;
  }
  const person = result.candidate ?? draft;
  const contact = {
    name: [person?.firstName, person?.lastName].filter(Boolean).join(" "),
    email: person?.email,
    phone: person?.phone,
    address: person?.residence,
    application: result.candidate,
    cvPath: result.candidate ? result.cvPath : undefined,
  };
  const entry = {
    ...event,
    category: "candidate" as const,
    message: "",
    subject: "",
    candidateId: null,
    contact,
    seenAt: null,
    reviewedAt: null,
    receivedAt: event.receivedAt ?? new Date(),
  };
  if (previous) {
    const updated = await tx
      .update(reviews)
      .set({
        ...entry,
        contact: sql`jsonb_strip_nulls(jsonb_build_object('reviewNotes',${reviews.contact}->'reviewNotes')) || ${JSON.stringify(contact)}::jsonb`,
      })
      .where(openDraft)
      .returning({ id: reviews.id });
    if (updated.length) return;
  }
  await tx.insert(reviews).values(entry).onConflictDoNothing();
}
