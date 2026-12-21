import { and, eq, isNull } from "drizzle-orm";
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

// Called under the channel's thread lock, after candidate duplicate checks.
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
      .onConflictDoUpdate({ target: reviews.id, set: fields });
    return;
  }
  if (result.inquiry) {
    await tx
      .insert(reviews)
      .values({
        ...event,
        category: "general",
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
  );
  if (!draft && !result.candidate) {
    // Cancellation or restart removes only the discarded draft's notification.
    if (previous) await tx.delete(reviews).where(openDraft);
    return;
  }
  const entry = {
    ...event,
    category: "candidate" as const,
    message: "",
    subject: "",
    candidateId: result.candidate?.id ?? null,
    seenAt: null,
    reviewedAt: null,
    receivedAt: event.receivedAt ?? new Date(),
  };
  if (previous) {
    const updated = await tx
      .update(reviews)
      .set(entry)
      .where(openDraft)
      .returning({ id: reviews.id });
    if (updated.length) return;
  }
  await tx.insert(reviews).values(entry).onConflictDoNothing();
}
