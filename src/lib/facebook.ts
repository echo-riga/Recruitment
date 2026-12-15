import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { eq, sql, and } from "drizzle-orm";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { Client } from "@neondatabase/serverless";
import {
  appSettings,
  candidates,
  messengerThreads as threads,
} from "@/db/schema";
import { ask, respond, type Reply, type Thread } from "./messenger";
import { candidateSchema } from "./model";
import { converseWithGroq } from "./groq";
import { extract } from "./messenger-extract";

export function configured() {
  return !!(
    process.env.FACEBOOK_VERIFY_TOKEN &&
    process.env.FACEBOOK_APP_SECRET &&
    process.env.FACEBOOK_PAGE_ACCESS_TOKEN &&
    process.env.FACEBOOK_PAGE_ID?.trim().match(/^\d+$/)
  );
}
export function matches(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function signed(raw: Buffer, header: string, secret: string) {
  return matches(
    header,
    "sha256=" + createHmac("sha256", secret).update(raw).digest("hex"),
  );
}
const eventSchema = z.object({
  sender: z.object({ id: z.string().regex(/^\d+$/) }),
  recipient: z.object({ id: z.string().regex(/^\d+$/) }),
  timestamp: z.number(),
  message: z
    .object({
      mid: z.string().min(1),
      is_echo: z.boolean().optional(),
      app_id: z.union([z.number(), z.string()]).optional(),
      text: z.string().optional(),
      quick_reply: z.object({ payload: z.string() }).optional(),
    })
    .optional(),
  postback: z
    .object({ mid: z.string().optional(), payload: z.string() })
    .optional(),
});
export type Incoming = {
  id: string;
  mid: string;
  text: string;
  manual: boolean;
  sender: string;
};
export function events(
  body: unknown,
  page: string,
  skipped: (reason: string) => void = () => {},
): Incoming[] {
  const payload = z
    .object({
      object: z.literal("page"),
      entry: z.array(
        z.object({
          id: z.string(),
          messaging: z.array(z.unknown()).optional(),
        }),
      ),
    })
    .safeParse(body);
  const result: Incoming[] = [];
  if (!payload.success) {
    skipped("unexpected payload");
    return result;
  }
  for (const entry of payload.data.entry) {
    if (entry.id !== page) {
      skipped("different Page ID");
      continue;
    }
    if (!entry.messaging?.length) skipped("no messaging events");
    for (const raw of entry.messaging ?? []) {
      const e = eventSchema.safeParse(raw);
      if (!e.success) {
        skipped("unexpected event format");
        continue;
      }
      const { sender, recipient, timestamp, message, postback } = e.data;
      if (
        timestamp < Date.now() - 86400000 ||
        timestamp > Date.now() + 300000
      ) {
        skipped("outside reply window");
        continue;
      }
      const manual = !!message?.is_echo;
      if (
        manual
          ? sender.id !== page || !!message?.app_id
          : recipient.id !== page || sender.id === page
      ) {
        skipped(manual ? "app echo" : "unexpected sender or recipient");
        continue;
      }
      const user = manual ? recipient.id : sender.id;
      const text =
        message?.quick_reply?.payload ?? postback?.payload ?? message?.text;
      if (!manual && !text?.trim()) {
        skipped("no text");
        continue;
      }
      result.push({
        id: page + ":" + user,
        sender: user,
        manual,
        mid: message?.mid ?? postback?.mid ?? String(timestamp),
        text: text?.slice(0, 2000) ?? "",
      });
    }
  }
  return result;
}
export async function respondWithGroq(
  state: Thread,
  text: string,
  existing?: ReturnType<typeof candidateSchema.parse>,
) {
  const fallback = respond(state, text, existing);
  const command = text
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, "")
    .replace(/’/g, "'");
  // Keep consent, confirmation, skip, handoff and other navigation deterministic.
  if (
    !state.consentAt ||
    !state.aiConsent ||
    state.stage !== "intake" ||
    /^(start over|restart|menu|stop|cancel|no thanks|decline|ayoko|general inquiry|general question|talk to an advisor|human|advisor|agent|i have a question|become an fa|become a financial advisor|apply|fa|i want to apply|interested po|interested|hi|hello|hey|good morning|good afternoon|good evening|kumusta|kamusta|done|review my details|review|finish|change something|edit|change|no|not quite|keep going|skip|skip for now|later)( po)?$/.test(
      command,
    )
  )
    return fallback;
  const checks = extract(
    text,
    state.draft ?? {},
    state.asked,
    !!state.reviewing || state.asked === "age",
  );
  if (
    checks.ordered ||
    checks.invalidDate ||
    checks.clarify ||
    Object.keys(checks.issues).length ||
    Object.keys(state.issues ?? {}).length
  ) return fallback;
  const ai = await converseWithGroq(text, state);
  if (!ai) return fallback;
  const result = respond(state, text, existing, ai.details);
  // The server owns review, save, and validation; never replace those replies.
  if (result.state.stage !== "intake" || !result.reply) return result;
  let next = result;
  if (ai.nextField) {
    const d = result.state.draft ?? {};
    const field = ai.nextField;
    const unavailable =
      result.state.skipped?.includes(field) ||
      (field === "age" && !!d.birthDate) ||
      (!!d[field] && !(field === "firstName" && !d.lastName));
    if (unavailable) return result;
    next = ask(result.state, field);
  } else {
    next = { ...result, state: { ...result.state, asked: state.asked } };
  }
  next.reply = { ...next.reply!, text: ai.reply };
  next.state.aiHistory = [
    ...(state.aiHistory ?? []),
    { user: text.slice(0, 1000), assistant: ai.reply },
  ].slice(-4);
  return next;
}

export async function processEvent(db: NeonDatabase, event: Incoming) {
  return db.transaction(async (tx) => {
    const { id, mid } = event;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`);
    const [config] = await tx
      .select()
      .from(appSettings)
      .where(eq(appSettings.id, "automation"));
    if (!config?.value.enabled || !config.value.facebook) return;
    const [row] = await tx
      .select()
      .from(threads)
      .where(eq(threads.id, id))
      .for("update");
    if (row?.recent.includes(mid))
      return row.pending?.mid === mid ? row.pending.reply : undefined;
    // Only the completed conversation can review its latest submission.
    const [record] = row?.state.stage === "complete" && row.candidateId
      ? await tx
          .select()
          .from(candidates)
          .where(eq(candidates.id, row.candidateId))
          .for("update")
      : [];
    const state: Thread = row?.state ?? { stage: "menu" };
    const result = event.manual
      ? { state: { stage: "paused" as const } }
      : await respondWithGroq(
          state,
          event.text,
          record ? candidateSchema.parse(record) : undefined,
        );
    // A repeated greeting must not displace the first greeting awaiting delivery.
    if (!result.reply && result.state === state && state.stage === "menu")
      return;
    if (result.candidate) await tx.insert(candidates).values(result.candidate);
    const saved = {
      id,
      candidateId: result.state.stage === "complete"
        ? result.candidate?.id ?? record?.id ?? null
        : null,
      state: result.state,
      recent: [mid, ...(row?.recent ?? [])].slice(0, 128),
      pending: result.reply ? { mid, reply: result.reply } : null,
      updatedAt: new Date(),
    };
    await tx
      .insert(threads)
      .values(saved)
      .onConflictDoUpdate({ target: threads.id, set: saved });
    return result.reply;
  });
}
export async function send(sender: string, reply: Reply) {
  const response = await fetch(
    "https://graph.facebook.com/v25.0/" +
      process.env.FACEBOOK_PAGE_ID?.trim() +
      "/messages",
    {
      method: "POST",
      headers: {
        Authorization:
          "Bearer " + process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim(),
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(5500),
      body: JSON.stringify({
        recipient: { id: sender },
        messaging_type: "RESPONSE",
        message: {
          text: reply.text,
          quick_replies: reply.options?.map((title) => ({
            content_type: "text",
            title,
            payload: title,
          })),
        },
      }),
    },
  );
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    console.error(
      "Messenger reply failed",
      response.status,
      Number(body?.error?.code),
      Number(body?.error?.error_subcode),
    );
    throw new Error("Delivery failed");
  }
}
export async function receive(incoming: Incoming[]) {
  if (!incoming.length) return 0;
  let sent = 0;
  if (!process.env.DATABASE_URL) throw new Error("Missing database");
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    const db = drizzle(client);
    for (const event of incoming) {
      const reply = await processEvent(db, event);
      if (!reply) continue;
      // Claim the pending response once. A failed send rolls back the claim
      // so Meta can retry without applying the applicant's answers twice.
      await db.transaction(async (tx) => {
        const claimed = await tx
          .update(threads)
          .set({ pending: null })
          .where(
            and(
              eq(threads.id, event.id),
              sql`${threads.pending}->>'mid' = ${event.mid}`,
            ),
          )
          .returning({ id: threads.id });
        if (claimed.length) {
          await send(event.sender, reply);
          sent++;
        }
      });
    }
    return sent;
  } finally {
    await client.end();
  }
}
