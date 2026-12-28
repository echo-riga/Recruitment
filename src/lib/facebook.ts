import { saveReview } from "@/lib/review-queue";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { setTtl } from "@vercel/blob";
import { eq, sql, and } from "drizzle-orm";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { Client } from "@neondatabase/serverless";
import {
  appSettings,
  candidates,
  resumes,
  messengerThreads as threads,
} from "@/db/schema";
import {
  ask,
  confirmationCommand,
  respond,
  review,
  type Reply,
  type Thread,
  type Result,
} from "./messenger";
import { stageCv } from "./messenger-cv";
import { candidateSchema } from "./model";
import { converseWithAI } from "./recruitment-ai";
import { extract } from "./messenger-extract";
import { applicationReceipt, type IntakeResult } from "./recruitment-intake";

import { pageCredentials, threadPage } from "./facebook-pages";
import type { FacebookPage } from "./messenger-welcome";
import { pageIntake, startsMessengerSession } from "./facebook-intake";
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
      attachments: z
        .array(
          z.object({
            type: z.string(),
            payload: z.unknown().optional(),
          }),
        )
        .optional(),
      quick_reply: z.object({ payload: z.string() }).optional(),
    })
    .optional(),
  postback: z
    .object({ mid: z.string().optional(), payload: z.string() })
    .optional(),
});
export type Incoming = {
  button?: "postback" | "quick_reply";
  files?: string[];
  id: string;
  mid: string;
  text: string;
  manual: boolean;
  sender: string;
  receivedAt?: Date;
};
export function events(
  body: unknown,
  pages: string | string[],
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
    const page = entry.id;
    if (!(Array.isArray(pages) ? pages : [pages]).includes(page)) {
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
      const files = message?.attachments
        ?.filter((a) => a.type === "file")
        .map(
          (a) =>
            z.object({ url: z.string() }).safeParse(a.payload).data?.url ?? "",
        );
      if (!manual && !text?.trim() && !files?.length) {
        skipped("no text");
        continue;
      }
      result.push({
        ...(message?.quick_reply
          ? { button: "quick_reply" as const }
          : postback
            ? { button: "postback" as const }
            : {}),
        ...(files?.length ? { files } : {}),
        id: page + ":" + user,
        sender: user,
        receivedAt: new Date(timestamp),
        manual,
        mid: message?.mid ?? postback?.mid ?? String(timestamp),
        text: text?.slice(0, 2000) ?? "",
      });
    }
  }
  return result;
}
export async function respondWithAI(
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
    state.cvPath ||
    !state.aiConsent ||
    state.stage !== "intake" ||
    fallback.state.stage !== "intake" ||
    confirmationCommand.test(command) ||
    (state.asked === "firstName" &&
      !!state.draft?.firstName &&
      !state.draft.lastName &&
      !command.endsWith("?")) ||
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
  )
    return fallback;
  const ai = await converseWithAI(text, state);
  if (!ai) return fallback;
  if (
    !ai.nextField &&
    !command.endsWith("?") &&
    Object.keys(ai.details).length === 0
  )
    return fallback;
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

export async function receiveCv(
  state: Thread,
  files: string[],
  caption: string,
  upload = stageCv,
): Promise<Result> {
  if (state.stage === "paused") return { state };
  if (!state.consentAt || !["intake", "review", "edit"].includes(state.stage)) {
    if (state.stage === "complete")
      return {
        state,
        reply: {
          text: "Your application is already saved. Attach a CV before confirming a new application.",
          options: ["Start over"],
        },
      };
    return respond(state, "Apply");
  }
  // A caption may contain the form, but an attachment never confirms a save.
  const typed = caption.trim() ? respond(state, caption) : undefined;
  if (typed && ["paused", "menu", "consent"].includes(typed.state.stage))
    return typed;
  const current = typed && !typed.candidate ? typed.state : state;
  const cv =
    files.length === 1 ? await upload(files[0]).catch(() => null) : null;
  const draft = { ...cv?.details, ...current.draft };
  const next = { ...current, draft, cvPath: cv?.path ?? current.cvPath };
  const result =
    current.reviewing && draft.firstName && draft.lastName
      ? review(next)
      : ask(next);
  const feedback = !cv
    ? "I couldn't attach that file. Please send one PDF or DOCX up to 5 MB, or continue without a new CV."
    : Object.keys(cv.details).length
      ? "CV attached. Please check the details before saving."
      : "CV attached. I couldn't read the details automatically, so please enter them here.";
  if (result.reply) result.reply.text = feedback + "\n\n" + result.reply.text;
  return result;
}

export async function processEvent(db: NeonDatabase, event: Incoming) {
  return db.transaction(async (tx) => {
    const { id, mid } = event;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`);
    const [config] = await tx
      .select()
      .from(appSettings)
      .where(eq(appSettings.id, "automation"));
    const kind = threadPage(id);
    if (!kind || !config?.value.enabled || !config.value[kind]) return;
    const [row] = await tx
      .select()
      .from(threads)
      .where(eq(threads.id, id))
      .for("update");
    if (row?.recent.includes(mid))
      return row.pending?.mid === mid ? row.pending.reply : undefined;
    // Only the completed conversation can review its latest submission.
    // Pre-existing threads without a delivery marker are already in progress.
    const state: Thread = row
      ? {
          ...row.state,
          introduced:
            !startsMessengerSession(kind, row.state, event, row.updatedAt) &&
            (row.state.introduced ?? true),
        }
      : { stage: "menu", introduced: false };
    let result: IntakeResult = event.manual
      ? { state: { ...state, stage: "paused", handoff: false } }
      : await pageIntake(kind, state, {
          text: event.text.slice(0, 12000),
          messenger: true,
          cvLimit: 5,
          rejected: (event.files?.length ?? 0) > 1,
          uploadCv:
            event.files?.length === 1
              ? () => stageCv(event.files![0])
              : undefined,
        });
    if (
      !event.manual &&
      state.stage === "complete" &&
      row?.candidateId &&
      !result.reply &&
      !result.inquiry &&
      /^review my details[.!]?$/i.test(event.text.trim())
    ) {
      const [record] = await tx
        .select({ candidate: candidates, cv: resumes.pathname })
        .from(candidates)
        .leftJoin(resumes, eq(resumes.candidateId, candidates.id))
        .where(eq(candidates.id, row.candidateId));
      if (record)
        result.reply = applicationReceipt(
          candidateSchema.parse(record.candidate),
          !!record.cv,
        );
    }
    // A repeated greeting must not displace the first greeting awaiting delivery.
    if (!result.reply && result.state === state && state.stage === "menu")
      return;
    if (result.candidate && result.cvPath) {
      const kept = await setTtl(result.cvPath, { ttlDays: null }).catch(
        () => null,
      );
      if (!kept) {
        result.cvPath = undefined;
        result.reply = {
          text:
            applicationReceipt(result.candidate, false).text +
            "\n\nWe couldn't save the attached CV. You can send it to the advisor when they get in touch.",
        };
      }
    }
    if (result.candidate) {
      await tx.insert(candidates).values(result.candidate);
      if (result.cvPath)
        await tx.insert(resumes).values({
          candidateId: result.candidate.id,
          pathname: result.cvPath,
        });
    }
    await saveReview(tx, state, result, {
      threadId: id,
      messageId: mid,
      channel: "facebook",
      sender: event.sender,
      receivedAt: event.receivedAt,
      message: event.text.slice(0, 12000),
    });
    const saved = {
      id,
      candidateId:
        result.state.stage === "complete" ||
        result.state.stage === "paused" ||
        result.state.handoff
          ? (result.candidate?.id ?? row?.candidateId ?? null)
          : null,
      // Pending replies can be replaced before delivery. Only the send
      // transaction below commits the introduction marker.
      state: { ...result.state, introduced: state.introduced },
      recent: [mid, ...(row?.recent ?? [])].slice(0, 128),
      pending: result.reply ? { mid, reply: result.reply } : null,
      updatedAt: new Date(
        Math.max(
          row?.updatedAt.getTime() ?? 0,
          event.receivedAt?.getTime() ?? Date.now(),
        ),
      ),
    };
    await tx
      .insert(threads)
      .values(saved)
      .onConflictDoUpdate({ target: threads.id, set: saved });
    return result.reply;
  });
}
export async function send(
  sender: string,
  reply: Reply,
  kind: FacebookPage = "facebook",
) {
  const page = pageCredentials(kind);
  if (!page) throw new Error("Facebook Page unavailable");
  const response = await fetch(
    "https://graph.facebook.com/v25.0/" + page.id + "/messages",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + page.token,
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
            // Messenger truncates quick reply titles after 20 characters.
            title: title === "I want to get a quote" ? "I want a quote" : title,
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
          .set({
            pending: null,
            state: sql`jsonb_set(${threads.state}, '{introduced}', 'true'::jsonb)`,
          })
          .where(
            and(
              eq(threads.id, event.id),
              sql`${threads.pending}->>'mid' = ${event.mid}`,
            ),
          )
          .returning({ id: threads.id });
        if (claimed.length) {
          const kind = threadPage(event.id);
          if (!kind) throw new Error("Unknown Facebook Page");
          await send(event.sender, reply, kind);
          sent++;
        }
      });
    }
    return sent;
  } finally {
    await client.end();
  }
}
