CREATE TABLE "gmail_connection" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"encrypted_refresh_token" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_applications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"message_id" text NOT NULL,
	"sender_email" text DEFAULT '' NOT NULL,
	"sender_name" text DEFAULT '' NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"mail_authentication" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"classification" text NOT NULL,
	"confidence" integer NOT NULL,
	"reason" text NOT NULL,
	"details" jsonb NOT NULL,
	"status" text DEFAULT 'review' NOT NULL,
	"candidate_id" uuid,
	CONSTRAINT "email_applications_message_id_unique" UNIQUE("message_id")
);
--> statement-breakpoint
CREATE INDEX "email_application_status_idx" ON "email_applications" USING btree ("status","received_at");
--> statement-breakpoint
ALTER TABLE "email_applications" ADD CONSTRAINT "email_applications_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE set null ON UPDATE no action;
