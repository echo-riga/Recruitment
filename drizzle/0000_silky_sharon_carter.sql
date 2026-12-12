CREATE TABLE "activities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "candidates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"birth_date" text DEFAULT '' NOT NULL,
	"age" integer,
	"degree" text DEFAULT '' NOT NULL,
	"residence" text DEFAULT '' NOT NULL,
	"employment" text DEFAULT '' NOT NULL,
	"exam" text DEFAULT 'Unknown' NOT NULL,
	"debriefing" text DEFAULT 'Unknown' NOT NULL,
	"status" text DEFAULT 'Unknown' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "candidate_name_idx" ON "candidates" USING btree ("last_name","first_name");--> statement-breakpoint
CREATE INDEX "candidate_email_idx" ON "candidates" USING btree ("email");