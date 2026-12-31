import { origins, periods, startOfPeriod } from "@/lib/dashboard";
import { facebookPageProfile } from "@/lib/facebook-profile";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { contactNotes, clients, candidates } from "@/db/schema";
import { authenticated, sameOrigin } from "@/lib/auth";
import {
  directory,
  findPeople,
  sources,
  roles,
  type Entry,
} from "@/lib/contacts";
import {
  contactList,
  contactMetrics,
  originalContacts,
  timelineQuery,
} from "@/lib/contact-queries";
import { facebookProfile } from "@/lib/facebook-profile";
import type { Person } from "@/lib/contacts";
import { demoPage, threadPage } from "@/lib/facebook-pages";
import { pageLabels } from "@/lib/messenger-welcome";
import { candidateSchema } from "@/lib/model";
import { clientSchema } from "@/lib/agency";

const respond = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status = 400) => respond({ error }, status);
const options = z.object({
  origin: z
    .enum(
      Object.keys(origins) as [
        keyof typeof origins,
        ...(keyof typeof origins)[],
      ],
    )
    .optional(),
  period: z
    .enum(
      Object.keys(periods) as [
        keyof typeof periods,
        ...(keyof typeof periods)[],
      ],
    )
    .default("all"),
  record: z.uuid().optional(),
  page: z.coerce.number().int().min(0).max(100000).default(0),
  q: z.string().max(200).default(""),
  role: z.enum(rolesKeys()).optional(),
  source: z
    .enum(
      Object.keys(sources) as [
        keyof typeof sources,
        ...(keyof typeof sources)[],
      ],
    )
    .optional(),
  exclude: z.uuid().optional(),
});
function rolesKeys() {
  return Object.keys(roles) as [keyof typeof roles, ...(keyof typeof roles)[]];
}
export async function GET(req: Request) {
  if (!(await authenticated())) return fail("Sign in required.", 401);
  const params = new URL(req.url).searchParams;
  const parsed = options.safeParse(Object.fromEntries(params));
  if (!parsed.success) return fail("Invalid contact filters.");
  const { record, q, source, role, exclude, page } = parsed.data;
  try {
    const db = getDb();
    const start = startOfPeriod(parsed.data.period);
    if (params.get("view") === "avatars") {
      const [hire, inquire] = await Promise.all([
        facebookPageProfile("facebook"),
        facebookPageProfile("inquiry"),
      ]);
      return respond({ hire, inquire });
    }
    if (params.get("view") === "metrics") {
      const { sources, ...mail } = (
        await db.execute(contactMetrics(start, startOfPeriod("month")!))
      ).rows[0];
      return respond({ sources: sources ?? {}, mail });
    }
    const origin = parsed.data.origin;
    const allowed = origin
      ? new Set(
          (
            await db.execute(
              sql`select profile_id from (${originalContacts(start)}) profiles where origin=${origin}`,
            )
          ).rows.map((row) => row.profile_id),
        )
      : null;
    const entries = (await db.execute(contactList)).rows.map((row) => ({
      ...row,
      first: new Date(String(row.first)).toISOString(),
      last: new Date(String(row.last)).toISOString(),
    })) as Entry[];
    const { list, people, matches, records } = directory(entries);
    async function display(person: Person) {
      if (!person.name.startsWith("Messenger ·")) return person;
      const fb = records.get(person.id)?.find((r) => r.channel === "facebook");
      const page = fb?.threadId && threadPage(fb.threadId);
      if (!fb || !page) return person;
      const profile = await facebookProfile(fb.sender, page);
      return {
        ...person,
        name: profile.name || person.name,
        photo: profile.photo,
      };
    }
    if (record) {
      const id = entries.find((e) => e.id === record)?.profile;
      const person = id && people.get(id);
      if (!id || !person)
        return fail("This contact is no longer available.", 404);
      const events = (await db.execute(timelineQuery(id))).rows;
      const timeline = events.map(({ thread_id, ...event }) => {
        const page =
          event.channel === "facebook" &&
          (demoPage(String(thread_id)) ?? threadPage(String(thread_id)));
        return { ...event, page: page ? pageLabels[page] : undefined };
      });
      return respond({
        person: await display(person),
        suggestions: matches(person),
        timeline,
      });
    }
    const filtered = findPeople(list, q).filter(
      (p) =>
        (!allowed || allowed.has(p.id)) &&
        (!source || p.source === source) &&
        (!role || p.roles.includes(role)) &&
        p.id !== exclude,
    );
    const size = 25;
    // A representative record opens the current profile even after another merge.
    const anchors = new Map(entries.map((e) => [e.profile, e.id]));
    return respond({
      items: await Promise.all(
        filtered.slice(page * size, (page + 1) * size).map(async (p) => ({
          ...(await display(p)),
          record: anchors.get(p.id),
        })),
      ),
      total: filtered.length,
    });
  } catch {
    return fail("Could not load contacts. Please retry.", 503);
  }
}

const action = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("note"),
    id: z.uuid(),
    body: z.string().trim().min(1).max(2000),
  }),
  z.object({ action: z.literal("merge"), id: z.uuid(), other: z.uuid() }),
  z.object({
    action: z.literal("candidate"),
    id: z.uuid(),
    ...candidateSchema.pick({
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
    }).shape,
  }),
  z.object({
    action: z.literal("client"),
    id: z.uuid(),
    ...clientSchema.pick({ name: true, email: true, phone: true }).shape,
  }),
]);
export async function POST(req: Request) {
  if (!(await authenticated())) return fail("Sign in required.", 401);
  if (!sameOrigin(req)) return fail("Invalid origin.", 403);
  const parsed = action.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return fail("Check the required fields, email and phone number.");
  const input = parsed.data;
  try {
    const db = getDb();
    const profile = input.id;
    if (input.action === "note") {
      const result =
        await db.execute(sql`insert into ${contactNotes}(profile_id,body)
 select profile_id,${input.body} from contact_records where profile_id=${profile} order by id limit 1 for update`);
      if (!result.rowCount)
        return fail("Contact changed. Refresh and try again.", 409);
    } else if (input.action === "merge") {
      if (input.other === profile) return fail("Choose another contact.");
      await db.execute(
        sql`select link_profiles(${profile}::uuid,${input.other}::uuid)`,
      );
    } else {
      const id = crypto.randomUUID();
      const updatedAt = new Date().toISOString();
      const table = input.action === "candidate" ? candidates : clients;
      // Serialize conversions and insert only once, including double-clicks and retries.
      const insert =
        input.action === "candidate"
          ? sql`insert into candidates(id,first_name,last_name,email,phone,updated_at,status)
 select ${id},${input.firstName},${input.lastName},${input.email},${input.phone},${updatedAt},'In Progress'`
          : sql`insert into clients(id,name,email,phone,updated_at)
 select ${id},${input.name},${input.email},${input.phone},${updatedAt}`;
      await db.batch([
        db.execute(
          sql`select id from contact_records where profile_id=${profile} order by id for update`,
        ),
        db.execute(
          sql`${insert} where not exists(select from contact_records r join ${table} t on t.id=r.id where r.profile_id=${profile})`,
        ),
        db.execute(
          sql`select link_profiles(${profile}::uuid,(select profile_id from contact_records where id=${id}))`,
        ),
      ]);
    }
    return respond({ ok: true });
  } catch {
    return fail(
      "Could not save. Refresh the contact and check for an existing record.",
      409,
    );
  }
}
