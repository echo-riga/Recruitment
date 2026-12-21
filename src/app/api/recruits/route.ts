import { facebookProfile } from "@/lib/facebook-profile";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { messengerThreads, recruitInquiries } from "@/db/schema";
import { authenticated } from "@/lib/auth";

const pageSize = 25;
const pageNumber = z.coerce.number().int().min(0).max(100000);

export async function GET(req: Request) {
  if (!(await authenticated()))
    return Response.json({ error: "Sign in required." }, { status: 401 });

  const params = new URL(req.url).searchParams;
  const draftPage = pageNumber.safeParse(params.get("draftPage") ?? 0);
  const inquiryPage = pageNumber.safeParse(params.get("inquiryPage") ?? 0);
  if (!draftPage.success || !inquiryPage.success)
    return Response.json({ error: "Invalid page." }, { status: 400 });

  try {
    const db = getDb();
    const [drafts, inquiries] = await Promise.all([
      db
        .select({
          id: messengerThreads.id,
          state: messengerThreads.state,
          updatedAt: messengerThreads.updatedAt,
        })
        .from(messengerThreads)
        .where(
          and(
            isNull(messengerThreads.candidateId),
            sql`jsonb_typeof(${messengerThreads.state}->'draft') = 'object' and ${messengerThreads.state} ? 'consentAt' and ${messengerThreads.state}->>'stage' in ('intake', 'review', 'edit', 'paused', 'menu', 'client')`,
          ),
        )
        .orderBy(desc(messengerThreads.updatedAt), asc(messengerThreads.id))
        .limit(pageSize + 1)
        .offset(draftPage.data * pageSize),
      db
        .select()
        .from(recruitInquiries)
        .orderBy(
          asc(sql`${recruitInquiries.reviewedAt} is not null`),
          desc(recruitInquiries.receivedAt),
          asc(recruitInquiries.id),
        )
        .limit(pageSize + 1)
        .offset(inquiryPage.data * pageSize),
    ]);
    return Response.json(
      {
        drafts: drafts.slice(0, pageSize).map(({ id, state, updatedAt }) => ({
          id,
          channel: id.startsWith("gmail:") ? "gmail" : "facebook",
          stage: state.stage,
          details: state.draft,
          hasCv: !!state.cvPath,
          updatedAt,
        })),
        inquiries: await Promise.all(
          inquiries
            .slice(0, pageSize)
            .map(
              async ({
                id,
                channel,
                sender,
                subject,
                message,
                receivedAt,
                seenAt,
                reviewedAt,
              }) => ({
                profile:
                  channel === "facebook"
                    ? await facebookProfile(sender)
                    : undefined,
                id,
                channel,
                sender,
                subject,
                message,
                receivedAt,
                seenAt,
                reviewedAt,
              }),
            ),
        ),
        moreDrafts: drafts.length > pageSize,
        moreInquiries: inquiries.length > pageSize,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      {
        error:
          "Unable to load recruits. Check the database connection and migrations.",
      },
      { status: 503 },
    );
  }
}

const change = z.object({
  id: z.string().uuid(),
  action: z.enum(["seen", "reviewed"]),
});

export async function PATCH(req: Request) {
  if (!(await authenticated()))
    return Response.json({ error: "Sign in required." }, { status: 401 });
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return Response.json({ error: "Invalid origin." }, { status: 403 });

  const input = change.safeParse(await req.json().catch(() => null));
  if (!input.success)
    return Response.json({ error: "Invalid review action." }, { status: 400 });

  try {
    const { id, action } = input.data;
    const [updated] = await getDb()
      .update(recruitInquiries)
      .set({
        seenAt: sql`coalesce(${recruitInquiries.seenAt}, now())`,
        ...(action === "reviewed"
          ? { reviewedAt: sql`coalesce(${recruitInquiries.reviewedAt}, now())` }
          : {}),
      })
      .where(eq(recruitInquiries.id, id))
      .returning({ id: recruitInquiries.id });
    return updated
      ? Response.json({ ok: true })
      : Response.json({ error: "Inquiry not found." }, { status: 404 });
  } catch {
    return Response.json(
      { error: "Unable to update the inquiry." },
      { status: 503 },
    );
  }
}
