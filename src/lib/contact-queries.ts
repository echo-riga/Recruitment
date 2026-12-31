import { demoPages, pageCredentials } from "./facebook-pages";
import { contactRecords } from "@/db/schema";
import type { Origin } from "./dashboard";
import { sql } from "drizzle-orm";

// Omit note bodies, messages, résumés and application details from list queries.
export const contactList = sql`
with members as (
 select id,concat_ws(' ',first_name,last_name) as name,email,phone,'candidate' as role,
  'directory' as channel,'' as sender,null::text as thread, nullif(updated_at,'')::timestamptz as changed
 from candidates
 union all
 select id,name,email,phone,'client','directory','',null,nullif(updated_at,'')::timestamptz from clients
 union all
 select i.id,coalesce(i.contact->>'name',trim(concat_ws(' ',draft->>'firstName',draft->>'lastName'))),
 coalesce(nullif(i.contact->>'email',''),draft->>'email',case when i.channel in ('gmail','website') then i.sender else '' end),
 coalesce(i.contact->>'phone',draft->>'phone',''),
 case when i.channel='website' then 'general' when i.category='candidate' then 'applicant' when i.category='client' then 'lead' else 'general' end,
 i.channel,i.sender,case when i.channel='facebook' then i.thread_id end,greatest(i.received_at,i.reviewed_at)
 from recruit_inquiries i
 left join lateral (select state->'draft' draft from messenger_threads where id=i.thread_id and
  i.category='candidate' and i.candidate_id is null and state ? 'consentAt') d on true
)
select m.id,m.name,m.email,m.phone,m.role,m.channel,m.sender,m.thread as "threadId",r.profile_id as profile,r.source,
r.first_at as first,greatest(m.changed,n.latest,r.recorded_at) as last
from members m join contact_records r on r.id=m.id
left join (select profile_id,max(created_at) latest from contact_notes group by profile_id) n using(profile_id)`;

export function originalContacts(start: string | null) {
  const hire = pageCredentials("facebook")?.id ?? null;
  const inquire = pageCredentials("inquiry")?.id ?? null;
  return sql`select distinct on (r.profile_id) r.profile_id,
 case when r.source<>'facebook' then r.source
 when split_part(i.thread_id,':',1) in (${hire}, ${demoPages.facebook}) then 'hire'
 when split_part(i.thread_id,':',1) in (${inquire}, ${demoPages.inquiry}) then 'inquire'
 else 'facebook' end as origin
 from contact_records r left join recruit_inquiries i on i.id=r.id and i.channel='facebook'
 where ${start ? sql`r.first_at>=${start}::timestamptz` : sql`true`}
 order by r.profile_id, i.received_at nulls last,r.id`;
}
export function contactMetrics(start: string | null, month: string) {
  return sql`with grouped as (select origin,count(*)::int as n from (${originalContacts(start)}) original group by origin)
 select (select json_object_agg(origin,n) from grouped) as sources,
 count(*)::int as total,count(*) filter(where reviewed_at is null)::int as waiting,
 count(*) filter(where reviewed_at is not null)::int as reviewed,
 count(*) filter(where received_at>=${month}::timestamptz)::int as monthly
 from recruit_inquiries where channel='website' and ${start ? sql`received_at>=${start}::timestamptz` : sql`true`}`;
}

export const timelineQuery = (id: string) => sql`
with records as (select * from contact_records where profile_id=${id})
select i.id::text, i.received_at as at,i.channel,i.subject,i.sender,i.thread_id,
 case when i.channel='website' then 'Portfolio mail' when i.category='candidate' then case when i.candidate_id is null then 'Application inquiry' else 'Application submitted' end
 when i.category='client' then 'Plan inquiry' else 'General inquiry' end as title,i.message as body
 from records r join recruit_inquiries i using(id)
union all select i.id::text||'-review',i.reviewed_at,i.channel,null,null,i.thread_id,'Marked as reviewed',''
 from records r join recruit_inquiries i using(id) where i.reviewed_at is not null
union all select r.id::text, r.recorded_at,'directory',null,null,null,
 case when c.id is not null then 'Candidate · '||concat_ws(' ',c.first_name,c.last_name)||' · '||c.status else 'Client · '||l.name end,
 coalesce(c.notes,l.notes,'')
 from records r left join candidates c on r.id=c.id left join clients l on r.id=l.id
 where c.id is not null or l.id is not null
union all select id::text,created_at,null,null,null,null,'Staff note',body from contact_notes where profile_id=${id}
order by at desc,id`;

// Resolve the same first-contact source used by the dashboard, including linked Page threads.
export function recordOrigins() {
  return sql`(${originalContacts(null)}) as original`;
}
export const recordOrigin = sql<Origin>`coalesce(original.origin, 'directory')`;
// The insert trigger stamps new directory links with this transaction's now().
// An edit or import must never rewrite a previously recorded source.
export function initialSource(id: string, source: Origin) {
  return sql`update ${contactRecords} set source=${source}
    where id=${id} and source='directory' and recorded_at=now()`;
}
