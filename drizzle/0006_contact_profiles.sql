CREATE TABLE "contact_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"source" text NOT NULL,
	"first_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "contact_note_idx" ON "contact_notes" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "contact_profile_idx" ON "contact_records" USING btree ("profile_id");
--> statement-breakpoint
-- Keep original contact attribution even if a review is later removed.
-- Directory timestamps pre-dating this migration are last known edits.
LOCK TABLE candidates, clients, recruit_inquiries IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
INSERT INTO contact_records (id,profile_id,source,first_at,recorded_at)
SELECT id,id,'directory',stamp,stamp FROM (
 SELECT id, coalesce(nullif(updated_at,'')::timestamptz,now()) stamp FROM candidates
 UNION ALL SELECT id, coalesce(nullif(updated_at,'')::timestamptz,now()) FROM clients
) records;
--> statement-breakpoint
-- Only the application's own candidate reference or an existing conversation
-- establishes identity. Website thread IDs are rate-limit keys, never identities.
INSERT INTO contact_records (id,profile_id,source,first_at,recorded_at)
SELECT id,coalesce(candidate_id,first_value(id) over (
 partition by category,channel,case
 when channel='website' or category<>'general' then id::text
 when channel='facebook' then thread_id else sender end
 order by received_at,id)),channel,received_at,received_at FROM recruit_inquiries;
--> statement-breakpoint
WITH originals AS (
 SELECT DISTINCT ON (profile_id) profile_id,source,first_at FROM contact_records
 ORDER BY profile_id,(source='directory'),first_at,id
)
UPDATE contact_records r SET source=o.source,first_at=o.first_at
FROM originals o WHERE r.profile_id=o.profile_id;
--> statement-breakpoint
CREATE FUNCTION link_profiles(keep_id uuid, other_id uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE original contact_records%ROWTYPE;
BEGIN
 IF keep_id IS NULL OR other_id IS NULL THEN RAISE EXCEPTION 'Contact changed'; END IF;
 IF keep_id = other_id THEN RETURN; END IF;
 PERFORM 1 FROM contact_records WHERE profile_id IN (keep_id,other_id) ORDER BY id FOR UPDATE;
 IF NOT EXISTS (SELECT FROM contact_records WHERE profile_id=keep_id)
 OR NOT EXISTS (SELECT FROM contact_records WHERE profile_id=other_id)
 THEN RAISE EXCEPTION 'Contact changed'; END IF;
 SELECT * INTO original FROM contact_records WHERE profile_id IN (keep_id,other_id)
 ORDER BY (source='directory'),first_at,id LIMIT 1;
 UPDATE contact_records SET profile_id=keep_id,source=original.source,first_at=original.first_at
 WHERE profile_id IN (keep_id,other_id);
 UPDATE contact_notes SET profile_id=keep_id WHERE profile_id=other_id;
END $$;
--> statement-breakpoint
CREATE FUNCTION sync_contact_record() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 owner_id uuid;
 related uuid;
 origin text := 'directory';
 stamp timestamptz := now();
BEGIN
 IF TG_OP='DELETE' THEN
   DELETE FROM contact_records WHERE id=OLD.id RETURNING profile_id INTO owner_id;
   IF NOT EXISTS (SELECT FROM contact_records WHERE profile_id=owner_id) THEN
     DELETE FROM contact_notes WHERE profile_id=owner_id;
   END IF;
   RETURN OLD;
 END IF;
 IF TG_OP='INSERT' THEN
   IF TG_TABLE_NAME='recruit_inquiries' THEN
     origin:=NEW.channel;
     stamp:=NEW.received_at;
   END IF;
   INSERT INTO contact_records(id,profile_id,source,first_at,recorded_at)
     VALUES(NEW.id,gen_random_uuid(),origin,stamp,stamp);
 END IF;
 IF TG_TABLE_NAME='recruit_inquiries' THEN
   IF NEW.candidate_id IS NOT NULL THEN
     related:=NEW.candidate_id;
   ELSIF NEW.category='general' AND NEW.channel IN ('gmail','facebook') THEN
     SELECT id INTO related FROM recruit_inquiries
       WHERE category='general' AND channel=NEW.channel AND sender=NEW.sender
       AND (channel='gmail' OR thread_id=NEW.thread_id) AND id<>NEW.id
       ORDER BY received_at DESC LIMIT 1;
   END IF;
   IF related IS NOT NULL THEN
     PERFORM link_profiles(
      (SELECT profile_id FROM contact_records WHERE id=related),
      (SELECT profile_id FROM contact_records WHERE id=NEW.id));
   END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER candidate_contact AFTER INSERT OR DELETE ON candidates FOR EACH ROW EXECUTE FUNCTION sync_contact_record();
--> statement-breakpoint
CREATE TRIGGER client_contact AFTER INSERT OR DELETE ON clients FOR EACH ROW EXECUTE FUNCTION sync_contact_record();
--> statement-breakpoint
CREATE TRIGGER inquiry_contact AFTER INSERT OR DELETE OR UPDATE OF candidate_id ON recruit_inquiries FOR EACH ROW EXECUTE FUNCTION sync_contact_record();
