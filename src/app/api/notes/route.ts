import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { authenticated, sameOrigin } from "@/lib/auth";
import { getDb } from "@/db";
import { clients, candidates } from "@/db/schema";

const input = z.object({
  kind: z.enum(["client", "recruit"]),
  id: z.uuid(),
  previous: z.string().max(5000),
  notes: z.string().max(5000),
});
export async function PATCH(request: Request) {
  if (!(await authenticated()))
    return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!sameOrigin(request))
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: "Invalid notes or record." },
      { status: 400 },
    );
  const { kind, id, previous, notes } = parsed.data;
  const table = kind === "client" ? clients : candidates;
  try {
    // Compare only notes, so unrelated updates never get overwritten or block an edit.
    const [saved] = await getDb()
      .update(table)
      .set({ notes, updatedAt: new Date().toISOString() })
      .where(and(eq(table.id, id), eq(table.notes, previous)))
      .returning();
    if (!saved)
      return Response.json(
        {
          error:
            "These notes changed or the record was removed. Copy your draft and refresh to check before saving again.",
        },
        { status: 409 },
      );
    return Response.json(saved);
  } catch {
    return Response.json(
      { error: "Could not save notes. Please try again." },
      { status: 500 },
    );
  }
}
