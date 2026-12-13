CREATE TABLE "candidate_resumes" (
	"candidate_id" uuid PRIMARY KEY NOT NULL,
	"pathname" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "candidate_resumes" ADD CONSTRAINT "candidate_resumes_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE restrict ON UPDATE no action;