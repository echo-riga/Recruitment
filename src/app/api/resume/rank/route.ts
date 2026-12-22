import { get } from "@vercel/blob";
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { resumes } from "@/db/schema";
import { authenticated, sameOrigin } from "@/lib/auth";
import { maxResumeBytes, resumeExtension } from "@/lib/resume";
import { validResume } from "@/lib/validate-resume";
import { readText } from "@/lib/messenger-cv";
import { employment, type Assessment } from "@/lib/employment";
import { interpretMinimum } from "@/lib/rank-prompt";

const input = z.object({
  prompt: z.string().trim().min(1).max(400).optional(),
  ids: z.array(z.uuid()).max(4),
});
async function assess(id: string, path?: string): Promise<Assessment> {
  if (!path) return { id, problem: "No résumé attached" };
  try {
    const ext = resumeExtension(path);
    const file = await get(path, { access: "private", useCache: false });
    if (!ext || file?.statusCode !== 200 || file.blob.size > maxResumeBytes)
      throw new Error();
    const bytes = Buffer.from(await new Response(file.stream).arrayBuffer());
    if (!validResume(bytes, ext)) throw new Error();
    const text = await readText(bytes, ext, true);
    if (!text.trim()) return { id, problem: "No readable text" };
    if (text.length > 120000) return { id, problem: "Document too long" };
    const experience = employment(text);
    return experience
      ? { id, experience }
      : { id, problem: "No clear employment dates or experience total" };
  } catch {
    return { id, problem: "Could not read this résumé" };
  }
}
export async function POST(req: Request) {
  const error = (message: string, status: number) =>
    Response.json({ error: message }, { status });
  if (!(await authenticated())) return error("Sign in required", 401);
  if (!sameOrigin(req)) return error("Invalid origin", 403);
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error("Invalid ranking request", 400);
  const { prompt, ids } = parsed.data;
  const criteria = prompt ? await interpretMinimum(prompt) : undefined;
  if (prompt && !criteria)
    return error(
      "Use total work experience, for example “Rank candidates with 2+ years of employment”. Other criteria are not supported.",
      422,
    );
  if (!ids.length) return Response.json({ criteria, rows: [] });
  try {
    const files = await getDb()
      .select()
      .from(resumes)
      .where(inArray(resumes.candidateId, ids));
    const rows: Assessment[] = [];
    for (const id of new Set(ids)) {
      if (req.signal.aborted) return error("Ranking cancelled", 499);
      rows.push(
        await assess(id, files.find((f) => f.candidateId === id)?.pathname),
      );
    }
    return Response.json(
      { criteria, rows },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return error("Unable to load résumés. Please try again.", 503);
  }
}
