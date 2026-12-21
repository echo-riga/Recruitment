ALTER TABLE "recruit_inquiries" ADD COLUMN "category" text DEFAULT 'general' NOT NULL;--> statement-breakpoint
ALTER TABLE "recruit_inquiries" ADD COLUMN "contact" jsonb;--> statement-breakpoint
ALTER TABLE "recruit_inquiries" ADD COLUMN "candidate_id" uuid;--> statement-breakpoint
ALTER TABLE "recruit_inquiries" ADD CONSTRAINT "recruit_inquiries_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inquiry_review_idx" ON "recruit_inquiries" USING btree ("reviewed_at","category","received_at");
--> statement-breakpoint
UPDATE recruit_inquiries SET category = 'client'
WHERE channel = 'facebook' AND subject = 'Quote inquiry';
--> statement-breakpoint
-- Only backfill submitted or started applications linked to a conversation.
-- Manual imports have no application event and stay in the directory.
INSERT INTO recruit_inquiries
  (thread_id, message_id, channel, sender, category, candidate_id, message, received_at)
SELECT t.id, 'application:' || t.id,
  CASE WHEN t.id LIKE 'gmail:%' THEN 'gmail' ELSE 'facebook' END,
  CASE WHEN t.id LIKE 'gmail:%' THEN coalesce(c.email, t.state->'draft'->>'email', '')
       ELSE split_part(t.id, ':', 2) END,
  'candidate', t.candidate_id, '', t.updated_at
FROM messenger_threads t
LEFT JOIN candidates c ON c.id = t.candidate_id
WHERE t.candidate_id IS NOT NULL OR
  (jsonb_typeof(t.state->'draft') = 'object' AND t.state ? 'consentAt')
ON CONFLICT DO NOTHING;
