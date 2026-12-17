import { check, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { portalUsersTable } from "./users";

export type CourseSessionRecord = {
  startsAt: string;
  endsAt: string;
  kind: "class" | "video";
  location: string;
};

// A cohort owns its entire immutable published schedule. A single enrollment
// therefore reserves a seat on every day, not just the first session.
export const courseCohortsTable = pgTable("course_cohorts", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  offeringSlug: text("offering_slug", { enum: ["cpr-bls-provider", "cpr-instructor", "cna-consultation", "cna-course"] }).notNull(),
  timezone: text("timezone").notNull(),
  instructorId: text("instructor_id").notNull(),
  sessions: jsonb("sessions").$type<CourseSessionRecord[]>().notNull(),
  capacity: integer("capacity").notNull().default(8),
  status: text("status", { enum: ["draft", "open", "closed", "cancelled"] }).notNull().default("draft"),
  createdByUserId: uuid("created_by_user_id").references(() => portalUsersTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  check("course_cohorts_capacity_check", sql`${table.capacity} = case when ${table.offeringSlug} = 'cna-consultation' then 1 else 8 end`),
  check("course_cohorts_status_check", sql`${table.status} in ('draft', 'open', 'closed', 'cancelled')`),
  check("course_cohorts_offering_check", sql`${table.offeringSlug} in ('cpr-bls-provider', 'cpr-instructor', 'cna-consultation', 'cna-course')`),
  index("course_cohorts_status_idx").on(table.status),
]);

export const courseEnrollmentsTable = pgTable("course_enrollments", {
  id: uuid("id").defaultRandom().primaryKey(),
  cohortId: uuid("cohort_id").notNull().references(() => courseCohortsTable.id, { onDelete: "restrict" }),
  userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["active", "cancelled"] }).notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  uniqueIndex("course_enrollments_cohort_user_idx").on(table.cohortId, table.userId),
  index("course_enrollments_user_idx").on(table.userId),
  check("course_enrollments_status_check", sql`${table.status} in ('active', 'cancelled')`),
]);

export const insertCourseCohortSchema = createInsertSchema(courseCohortsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertCourseEnrollmentSchema = createInsertSchema(courseEnrollmentsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type CourseCohortRecord = typeof courseCohortsTable.$inferSelect;
export type CourseEnrollmentRecord = typeof courseEnrollmentsTable.$inferSelect;
