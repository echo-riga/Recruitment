import { NextRequest } from "next/server";
import { del, get, issueSignedToken, presignUrl, put } from "@vercel/blob";
import { and, eq } from "drizzle-orm";
import { unzipSync } from "fflate";
import { z } from "zod";
import { getDb } from "@/db";
import { candidates, resumes } from "@/db/schema";
import { authenticated } from "@/lib/auth";
import {
  maxResumeBytes,
  resumeTypes,
  resumeExtension,
  type ResumeType,
} from "@/lib/resume";

const error = (message: string, status: number) =>
  Response.json({ error: message }, { status });
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), extension: z.enum(["pdf", "docx"]) }),
  z.object({
    action: z.literal("finish"),
    ticket: z.string().uuid(),
    extension: z.enum(["pdf", "docx"]),
  }),
  z.object({ action: z.literal("remove") }),
]);
function valid(bytes: Buffer, ext: ResumeType) {
  if (!bytes.length || bytes.length > maxResumeBytes) return false;
  if (ext === "pdf")
    return (
      bytes.subarray(0, 5).toString() === "%PDF-" &&
      bytes.subarray(-1024).includes("%%EOF")
    );
  try {
    // Inspect the ZIP directory without decompressing untrusted entries.
    const entries = new Set<string>();
    unzipSync(bytes, {
      filter: (file) => {
        entries.add(file.name);
        return false;
      },
    });
    return (
      entries.has("[Content_Types].xml") &&
      entries.has("word/document.xml") &&
      !entries.has("word/vbaProject.bin")
    );
  } catch {
    return false;
  }
}
async function handle(req: NextRequest) {
  if (!(await authenticated())) return error("Sign in required", 401);
  if (req.method === "POST" && req.headers.get("origin") !== req.nextUrl.origin)
    return error("Invalid origin", 403);
  const id = req.nextUrl.searchParams.get("id");
  if (!id || !z.string().uuid().safeParse(id).success)
    return error("Invalid candidate", 400);
  const db = getDb();
  const [row] = await db
    .select({ path: resumes.pathname })
    .from(candidates)
    .leftJoin(resumes, eq(candidates.id, resumes.candidateId))
    .where(eq(candidates.id, id));
  if (!row) return error("Candidate not found", 404);
  const previous = row.path;
  if (req.method === "GET") {
    if (!previous) return error("No résumé attached", 404);
    const ext = resumeExtension(previous);
    const result = await get(previous, { access: "private", useCache: false });
    if (!ext || result?.statusCode !== 200)
      return error("Résumé unavailable", 404);
    const inline = ext === "pdf" && !req.nextUrl.searchParams.has("download");
    return new Response(result.stream, {
      headers: {
        "Content-Type": resumeTypes[ext],
        "Content-Disposition":
          (inline ? "inline" : "attachment") +
          '; filename="resume.' +
          ext +
          '"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    });
  }
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error("Invalid résumé request", 400);
  const body = parsed.data;
  const conflict = () =>
    error("The résumé changed. Reload and try again.", 409);
  if (body.action === "remove") {
    if (previous) {
      await del(previous);
      await db
        .delete(resumes)
        .where(
          and(eq(resumes.candidateId, id), eq(resumes.pathname, previous)),
        );
    }
    return Response.json({ ok: true });
  }
  const ext = body.extension;
  const ticket = body.action === "start" ? crypto.randomUUID() : body.ticket;
  const pathname = "incoming/" + id + "/" + ticket + "." + ext;
  if (body.action === "start") {
    const limits = {
      pathname,
      maximumSizeInBytes: maxResumeBytes,
      allowedContentTypes: [resumeTypes[ext]],
      validUntil: Date.now() + 300000,
    };
    const token = await issueSignedToken({ ...limits, operations: ["put"] });
    const { presignedUrl } = await presignUrl(token, {
      ...limits,
      operation: "put",
      access: "private",
      allowOverwrite: false,
      addRandomSuffix: false,
      ttlDays: 1,
    });
    return Response.json(
      { ticket, url: presignedUrl },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  // Only the server writes permanent files. Interrupted staging uploads expire.
  const staged = await get(pathname, { access: "private", useCache: false });
  if (staged?.statusCode !== 200 || staged.blob.size > maxResumeBytes)
    return error("Upload missing or too large", 400);
  const bytes = Buffer.from(await new Response(staged.stream).arrayBuffer());
  if (!valid(bytes, ext)) {
    await del(pathname);
    return error("Choose a valid PDF or DOCX file up to 5 MB.", 400);
  }
  const saved = await put("resumes/" + crypto.randomUUID() + "." + ext, bytes, {
    access: "private",
    contentType: resumeTypes[ext],
  });
  const linked = previous
    ? await db
        .update(resumes)
        .set({ pathname: saved.pathname })
        .where(and(eq(resumes.candidateId, id), eq(resumes.pathname, previous)))
        .returning()
    : await db
        .insert(resumes)
        .values({ candidateId: id, pathname: saved.pathname })
        .onConflictDoNothing()
        .returning();
  if (!linked.length) {
    await del(saved.pathname);
    return conflict();
  }
  await del(previous ? [previous, pathname] : [pathname]).catch(() =>
    console.warn("Résumé cleanup pending"),
  );
  return Response.json({ ok: true });
}
export async function GET(req: NextRequest) {
  try {
    return await handle(req);
  } catch {
    return error(
      "Unable to access private résumé storage. Check the store connection and try again.",
      503,
    );
  }
}
export const POST = GET;
