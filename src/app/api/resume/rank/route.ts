import { get } from "@vercel/blob";
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { resumes } from "@/db/schema";
import { authenticated, sameOrigin } from "@/lib/auth";
import { maxResumeBytes, resumeExtension } from "@/lib/resume";
import { validResume } from "@/lib/validate-resume";
import { readText } from "@/lib/messenger-cv";
import { assessText, type Assessment } from "@/lib/resume-match";
import {
  criteriaSchema,
  interpretPrompt,
  type Criteria,
} from "@/lib/rank-prompt";

const input = z.union([
  z.object({
    prompt: z.string().trim().min(1).max(400),
    ids: z.array(z.uuid()).max(0),
  }),
  z.object({ criteria: criteriaSchema, ids: z.array(z.uuid()).min(1).max(4) }),
]);
async function assess(
  id: string,
  criteria: Criteria,
  path?: string,
): Promise<Assessment> {
  if (!path) return { id, problem: "No résumé attached" };
  try {
    const ext = resumeExtension(path);
    const file = await get(path, { access: "private", useCache: false });
    if (!ext || file?.statusCode !== 200 || file.blob.size > maxResumeBytes)
      throw new Error();
    const bytes = Buffer.from(await new Response(file.stream).arrayBuffer());
    if (!validResume(bytes, ext)) throw new Error();
    const text = await readText(bytes, ext, true);
    return assessText(id, text, criteria);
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
  if ("prompt" in parsed.data) {
    const criteria = await interpretPrompt(parsed.data.prompt);
    if (!criteria)
      return error(
        "Try a job-related skill, role, industry or experience requirement, such as “Python and SQL” or “2 years in sales”.",
        422,
      );
    return Response.json(
      { criteria },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const { ids, criteria } = parsed.data;
  try {
    const files = await getDb()
      .select()
      .from(resumes)
      .where(inArray(resumes.candidateId, ids));
    const rows: Assessment[] = [];
    for (const id of new Set(ids)) {
      if (req.signal.aborted) return error("Ranking cancelled", 499);
      rows.push(
        await assess(
          id,
          criteria,
          files.find((f) => f.candidateId === id)?.pathname,
        ),
      );
    }
    return Response.json(
      { rows },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return error("Unable to load résumés. Please try again.", 503);
  }
}
