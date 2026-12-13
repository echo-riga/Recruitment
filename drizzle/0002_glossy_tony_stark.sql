CREATE TABLE "messenger_threads" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_id" uuid,
	"state" jsonb NOT NULL,
	"recent" jsonb NOT NULL,
	"pending" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "messenger_threads" ADD CONSTRAINT "messenger_threads_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;