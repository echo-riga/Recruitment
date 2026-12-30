import { saveReview } from "@/lib/review-queue";
import { createHash } from "node:crypto";
import { Client } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { eq, sql } from "drizzle-orm";
import { gmailConfigured, matchesSecret } from "@/lib/auth";
import {
  appSettings,
  candidates,
  messengerThreads as threads,
  resumes,
} from "@/db/schema";
import {
  formatGmailReply,
  handleMail,
  latestText,
  mailSchema,
} from "@/lib/gmail";
import { candidateDetails } from "@/lib/messenger";
import { candidateSchema } from "@/lib/model";
import { applicationReceipt } from "@/lib/recruitment-intake";
import { setTtl } from "@vercel/blob";

export async function POST(req: Request) {
  if (!gmailConfigured())
    return Response.json(
      { error: "Gmail server configuration incomplete" },
      { status: 503 },
    );
  if (
    !matchesSecret(
      req.headers.get("x-gmail-secret"),
      process.env.GMAIL_WEBHOOK_SECRET,
    )
  )
    return Response.json(
      { error: "Invalid Gmail webhook secret" },
      { status: 401 },
    );
  if (Number(req.headers.get("content-length")) > 4400000)
    return new Response(null, { status: 413 });
  const body = await req.json().catch(() => null);
  const parsed = mailSchema.safeParse(body);
  if (!parsed.success && body?.check !== true)
    return Response.json({ error: "Invalid message" }, { status: 400 });
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    const result = await drizzle(client).transaction(async (tx) => {
      const [settings] = await tx
        .select()
        .from(appSettings)
        .where(eq(appSettings.id, "automation"));
      const enabled = !!(settings?.value.enabled && settings.value.gmail);
      if (!enabled || !parsed.success) return { enabled };
      const mail = parsed.data;
      const id =
        "gmail:" +
        createHash("sha256")
          .update(mail.thread + ":" + mail.sender)
          .digest("hex");
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`);
      const [row] = await tx
        .select()
        .from(threads)
        .where(eq(threads.id, id))
        .for("update");
      if (row?.recent.includes(mail.mid))
        return {
          reply:
            row.pending?.mid === mail.mid ? row.pending.reply.text : undefined,
          manual: row.state.stage === "paused" && !row.state.handoff,
        };
      const out = await handleMail(row?.state, mail, async () => {
        if (!row?.candidateId) return;
        const [record] = await tx
          .select({ candidate: candidates, cv: resumes.pathname })
          .from(candidates)
          .leftJoin(resumes, eq(resumes.candidateId, candidates.id))
          .where(eq(candidates.id, row.candidateId));
        if (record)
          return {
            candidate: candidateSchema.parse(record.candidate),
            cv: record.cv,
          };
      });
      if (out.upload) return { upload: true };
      if (!row && !out.reply && !out.manual && !out.inquiry) return {};
      if (out.candidate) {
        const email = out.candidate.email.toLowerCase();
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${email}))`);
        const [existing] = await tx
          .select({ id: candidates.id })
          .from(candidates)
          .where(sql`lower(${candidates.email}) = ${email}`)
          .limit(1);
        if (existing) {
          out.state = {
            ...out.state,
            stage: "paused",
            draft: candidateDetails(out.candidate),
            cvPath: out.cvPath,
          };
          out.manual = true;
          out.reply = applicationReceipt(out.candidate, false);
          delete out.candidate;
        } else if (out.cvPath) {
          const kept = await setTtl(out.cvPath, { ttlDays: null }).catch(
            () => null,
          );
          if (!kept) {
            out.cvPath = undefined;
            out.reply = {
              text:
                applicationReceipt(out.candidate, false).text +
                "\n\nWe couldn't save the attached CV. You can send it to the advisor when they get in touch.",
            };
          }
        }
        if (out.candidate) {
          await tx.insert(candidates).values(out.candidate);
          if (out.cvPath)
            await tx.insert(resumes).values({
              candidateId: out.candidate.id,
              pathname: out.cvPath,
            });
        }
      }
      if (out.reply)
        out.reply = {
          ...out.reply,
          text: formatGmailReply(out.reply.text),
        };
      await saveReview(tx, row?.state, out, {
        threadId: id,
        messageId: mail.mid,
        channel: "gmail",
        sender: mail.sender,
        receivedAt: mail.receivedAt ? new Date(mail.receivedAt) : undefined,
        subject: mail.subject,
        message: latestText(mail.text) || mail.subject,
      });
      const saved = {
        id,
        state: out.state,
        candidateId:
          out.state.stage === "complete" ||
          out.state.stage === "paused" ||
          out.state.hasSubmission
            ? (out.candidate?.id ?? row?.candidateId ?? null)
            : null,
        recent: [mail.mid, ...(row?.recent ?? [])].slice(0, 128),
        pending: out.reply ? { mid: mail.mid, reply: out.reply } : null,
        updatedAt: new Date(),
      };
      await tx
        .insert(threads)
        .values(saved)
        .onConflictDoUpdate({ target: threads.id, set: saved });
      return { reply: out.reply?.text, manual: out.manual };
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Gmail processing failed" }, { status: 503 });
  } finally {
    await client.end().catch(() => {});
  }
}
