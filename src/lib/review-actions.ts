import { z } from "zod";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { Client } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import {
  candidates,
  clients,
  recruitInquiries as reviews,
  contactRecords,
  resumes,
  messengerThreads,
} from "@/db/schema";
import { candidateSchema } from "./model";
import { clientSchema } from "./agency";

const base = z.object({ id: z.uuid(), version: z.string().min(1) });
export const reviewAction = z.discriminatedUnion("action", [
  base.extend({ action: z.literal("reviewed") }),
  base.extend({ action: z.literal("delete") }),
  base.extend({
    action: z.literal("notes"),
    notes: z.string().max(5000),
    previous: z.string().max(5000),
  }),
  base.extend({
    action: z.enum(["candidate", "client"]),
    name: z.string().trim().min(1).max(200),
    email: clientSchema.shape.email,
    phone: clientSchema.shape.phone,
    address: clientSchema.shape.address,
    previous: z.string().max(5000),
  }),
]);
type Transfer = Extract<
  z.infer<typeof reviewAction>,
  { action: "candidate" | "client" }
>;
type Tx = Parameters<Parameters<NeonDatabase["transaction"]>[0]>[0];
export async function transfer(tx: Tx, input: Transfer, scope: SQL) {
  const { id, version, action, name, email, phone, address } = input;
  const [row] = await tx
    .select()
    .from(reviews)
    .where(and(eq(reviews.id, id), eq(reviews.messageId, version)))
    .for("update");
  if (
    !row ||
    row.candidateId ||
    row.contact?.addedTo ||
    (row.contact?.reviewNotes ?? "") !== input.previous
  )
    return false;
  const [link] = await tx
    .select()
    .from(contactRecords)
    .where(eq(contactRecords.id, id))
    .for("update");
  if (!link) return false;
  const table = action === "candidate" ? candidates : clients;
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${action + ":" + (email.toLowerCase() || link.profileId)}))`,
  );
  const [existing] = await tx
    .select({ id: table.id })
    .from(table)
    .innerJoin(contactRecords, eq(contactRecords.id, table.id))
    .where(
      sql`${contactRecords.profileId}=${link.profileId} or (${email}<>'' and lower(${table.email})=lower(${email}))`,
    )
    .limit(1);
  if (existing) return false;
  const record = crypto.randomUUID(),
    updatedAt = new Date().toISOString();
  const common = { id: record, email, phone, updatedAt, notes: input.previous };
  if (action === "client") {
    await tx
      .insert(clients)
      .values(clientSchema.parse({ ...common, name, address, status: "New" }));
  } else {
    const submitted = row.contact?.application;
    const [thread] =
      row.category === "candidate" && !submitted
        ? await tx
            .select()
            .from(messengerThreads)
            .where(eq(messengerThreads.id, row.threadId))
        : [];
    const d = submitted ?? thread?.state.draft;
    const parts = name.split(/\s+/);
    const unchanged =
      [d?.firstName, d?.lastName].filter(Boolean).join(" ") === name;
    const candidate = candidateSchema.parse({
      ...common,
      firstName:
        unchanged && d?.firstName ? d.firstName : parts.slice(0, -1).join(" "),
      lastName: unchanged && d?.lastName ? d.lastName : parts.at(-1),
      birthDate: d?.birthDate ?? "",
      age: d?.age ?? null,
      degree: d?.degree ?? "",
      employment: d?.employment ?? "",
      residence: address,
      exam: "Unknown",
      debriefing: "Unknown",
      status: "In Progress",
      notes: [d?.notes, input.previous].filter(Boolean).join("\n"),
    });
    await tx.insert(candidates).values(candidate);
    if (row.contact?.cvPath)
      await tx
        .insert(resumes)
        .values({ candidateId: record, pathname: row.contact.cvPath });
  }
  await tx.execute(
    sql`select link_profiles(${link.profileId}::uuid,(select profile_id from contact_records where id=${record}))`,
  );
  await tx.execute(
    sql`update recruit_inquiries as entry set reviewed_at=coalesce(entry.reviewed_at,now()),seen_at=coalesce(entry.seen_at,now()), contact=coalesce(entry.contact,'{}'::jsonb)||jsonb_build_object('addedTo',${action}::text) from recruit_inquiries as shown ${scope}`,
  );
  return true;
}
export async function transferReview(input: Transfer, scope: SQL) {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    return await drizzle(client).transaction((tx) =>
      transfer(tx, input, scope),
    );
  } finally {
    await client.end().catch(() => {});
  }
}
