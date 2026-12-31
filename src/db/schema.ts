import type { Client } from "@/lib/agency";
import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { Candidate, Activity } from "@/lib/model";
import type { AutomationSettings } from "@/lib/agency";
import type { Thread, Reply } from "@/lib/messenger";
import type { Contact } from "@/lib/quote-contact";
export const candidates = pgTable(
  "candidates",
  {
    id: uuid("id").primaryKey(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    birthDate: text("birth_date").notNull().default(""),
    age: integer("age"),
    degree: text("degree").notNull().default(""),
    residence: text("residence").notNull().default(""),
    employment: text("employment").notNull().default(""),
    exam: text("exam").notNull().default("Unknown"),
    debriefing: text("debriefing").notNull().default("Unknown"),
    status: text("status").notNull().default("Unknown"),
    notes: text("notes").notNull().default(""),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("candidate_name_idx").on(t.lastName, t.firstName),
    index("candidate_email_idx").on(t.email),
  ],
);
export const resumes = pgTable("candidate_resumes", {
  candidateId: uuid("candidate_id")
    .primaryKey()
    .references(() => candidates.id, { onDelete: "restrict" }),
  pathname: text("pathname").notNull(),
});
export const activities = pgTable("activities", {
  id: uuid("id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  data: jsonb("data").$type<Activity>().notNull(),
});
export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    status: text("status").$type<Client["status"]>().notNull().default("New"),
    address: text("address").notNull().default(""),
    notes: text("notes").notNull().default(""),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("client_name_idx").on(t.name)],
);
export const appSettings = pgTable("app_settings", {
  id: text("id").primaryKey(),
  value: jsonb("value").$type<AutomationSettings>().notNull(),
});
export const messengerThreads = pgTable("messenger_threads", {
  id: text("id").primaryKey(),
  candidateId: uuid("candidate_id").references(() => candidates.id, {
    onDelete: "cascade",
  }),
  state: jsonb("state").$type<Thread>().notNull(),
  recent: jsonb("recent").$type<string[]>().notNull(),
  pending: jsonb("pending").$type<{ mid: string; reply: Reply }>(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const recruitInquiries = pgTable(
  "recruit_inquiries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: text("thread_id").notNull(),
    messageId: text("message_id").notNull(),
    category: text("category", { enum: ["candidate", "client", "general"] })
      .notNull()
      .default("general"),
    contact: jsonb("contact").$type<
      Contact & {
        application?: Candidate;
        cvPath?: string;
        reviewNotes?: string;
        addedTo?: "candidate" | "client";
        notification?: "pending" | "sent" | "unconfirmed";
      }
    >(),
    candidateId: uuid("candidate_id").references(() => candidates.id, {
      onDelete: "cascade",
    }),
    channel: text("channel", {
      enum: ["gmail", "facebook", "website"],
    }).notNull(),
    sender: text("sender").notNull(),
    subject: text("subject").notNull().default(""),
    message: text("message").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    seenAt: timestamp("seen_at", { withTimezone: true }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("recruit_inquiries_event_idx").on(
      t.channel,
      t.threadId,
      t.messageId,
    ),
    index("inquiry_review_idx").on(t.reviewedAt, t.category, t.receivedAt),
  ],
);

// A record belongs to one contact. The original rows remain independently editable.
export const contactRecords = pgTable(
  "contact_records",
  {
    id: uuid("id").primaryKey(),
    profileId: uuid("profile_id").notNull(),
    source: text("source").notNull(),
    firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("contact_profile_idx").on(t.profileId)],
);
export const contactNotes = pgTable(
  "contact_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("contact_note_idx").on(t.profileId)],
);
