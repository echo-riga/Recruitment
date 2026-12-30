import { createHmac } from "node:crypto";
import { z } from "zod";
import { sql, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { recruitInquiries as reviews } from "@/db/schema";
import { postAppsScript, testerEmail } from "./gmail-poll";
import { websiteCategory } from "./messenger-routing";

export const websiteInput = z
  .object({
    id: z.uuid(),
    name: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[^\r\n\x00]+$/),
    email: testerEmail,
    phone: z
      .string()
      .trim()
      .min(5)
      .max(40)
      .regex(/^[+0-9 ().-]+$/)
      .refine((v) => /\d/.test(v)),
    message: z
      .string()
      .trim()
      .min(1)
      .max(5000)
      .regex(/^[^\x00]+$/),
    company_url: z.literal("").optional(),
  })
  .strict();
type Inquiry = Omit<z.infer<typeof websiteInput>, "company_url">;
type Sender = { url: string; secret: string };

export function contactSender(): Sender | undefined {
  const url = process.env.CONTACT_MAIL_URL?.trim();
  const secret = process.env.CONTACT_MAIL_SECRET?.trim();
  if (
    secret &&
    secret.length >= 32 &&
    url &&
    /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/.test(url)
  )
    return { url, secret };
}

export async function notifyWebsite(inquiry: Inquiry, sender: Sender) {
  const payload = JSON.stringify(inquiry);
  const time = Date.now();
  const signature = createHmac("sha256", sender.secret)
    .update("contact-v1\n" + time + "\n" + payload)
    .digest("base64");
  const signal = AbortSignal.timeout(15000);
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await postAppsScript(
      sender.url,
      { time, payload, signature },
      signal,
    );
    if (result?.status === "sent" || result?.status === "duplicate")
      return true;
    // Only "busy" guarantees the script did not attempt to send.
    if (result?.status !== "busy") break;
  }
  return false;
}

export async function acceptWebsite(
  input: Inquiry,
  ip: string,
  sender: Sender,
) {
  const { id, name, email, phone, message } = input;
  const db = getDb();
  const contact = { name, email, phone };
  const source =
    "website:" + createHmac("sha256", sender.secret).update(ip).digest("hex");
  // Neon batches use one transaction. Serialize admissions across serverless
  // instances and commit the review before contacting either external service.
  const [, admission] = await db.batch([
    db.execute(sql`select pg_advisory_xact_lock(hashtext('website-contact'))`),
    db.execute(sql`
      with prior as (
        select 1 from ${reviews} where channel='website' and message_id=${id}
          and sender=${email} and message=${message} and contact->>'name'=${name}
          and contact->>'phone'=${phone}
      ), accepted as (
        insert into ${reviews} (channel, thread_id, message_id, sender, message, contact)
        select 'website', ${source}, ${id}, ${email}, ${message},
          ${JSON.stringify({ ...contact, notification: "pending" })}::jsonb
        where not exists (select 1 from prior) and
          (select count(*) from ${reviews} where channel='website'
            and thread_id=${source} and received_at > now() - interval '10 minutes') < 5
        on conflict do nothing returning id
      )
      select (select id from accepted) as id, exists(select 1 from prior) as duplicate
    `),
  ]);
  const row = admission.rows[0];
  if (row?.duplicate) return "received";
  if (!row?.id) return "limited";
  const reviewId = String(row.id);
  const [category, sent] = await Promise.all([
    websiteCategory(message).catch(() => "general" as const),
    notifyWebsite({ id: reviewId, ...contact, message }, sender).catch(
      () => false,
    ),
  ]);
  if (!sent) console.warn("Website notification unconfirmed", reviewId);
  await db
    .update(reviews)
    .set({
      category,
      contact: { ...contact, notification: sent ? "sent" : "unconfirmed" },
    })
    .where(eq(reviews.id, reviewId));
  return "received";
}
