import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";
import type { Activity } from "@/lib/model";
import type { AutomationSettings } from "@/lib/agency";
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
