import { boolean, date, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { portalUsersTable } from "./users";

export const cprClassSignupsTable = pgTable("cpr_class_signups", {
  id: uuid("id").defaultRandom().primaryKey(),
  user_id: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  session_id: text("session_id").notNull(),
  name: text("name").notNull(),
  credentials: text("credentials").notNull().default(""),
  email: text("email").notNull(),
  phone: text("phone").notNull().default(""),
  type: text("type", { enum: ["etm", "hcp", "corp"] }).notNull(),
  rsvp_date: date("rsvp_date", { mode: "string" }).notNull(),
  price: integer("price").notNull(),
  paid: boolean("paid").notNull().default(false),
  attended_fri: boolean("attended_fri").notNull().default(false),
  attended_sat: boolean("attended_sat").notNull().default(false),
  attended_sun: boolean("attended_sun").notNull().default(false),
  certified: boolean("certified").notNull().default(false),
  notes: text("notes").notNull().default(""),
  confirmation_sent: boolean("confirmation_sent").notNull().default(false),
  notice_sent: boolean("notice_sent").notNull().default(false),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [uniqueIndex("cpr_class_signups_user_session_idx").on(table.user_id, table.session_id)]);

export const insertCprSignupSchema = createInsertSchema(cprClassSignupsTable).omit({ id: true, created_at: true, updated_at: true });
export type CprSignup = typeof cprClassSignupsTable.$inferSelect;
