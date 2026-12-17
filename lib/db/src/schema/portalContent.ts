import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { portalUsersTable } from "./users";

export const trainingCoursesTable = pgTable("training_courses", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  category: text("category").notNull(),
  durationMinutes: integer("duration_minutes").notNull().default(30),
  required: boolean("required").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [index("training_courses_active_sort_idx").on(table.active, table.sortOrder)]);

export const trainingProgressTable = pgTable("training_progress", {
  id: uuid("id").defaultRandom().primaryKey(),
  courseId: uuid("course_id").notNull().references(() => trainingCoursesTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["not_started", "in_progress", "completed"] }).notNull().default("not_started"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  uniqueIndex("training_progress_course_user_unique").on(table.courseId, table.userId),
  index("training_progress_user_status_idx").on(table.userId, table.status),
]);

export const portalMeetingsTable = pgTable("portal_meetings", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  category: text("category").notNull(),
  location: text("location").notNull().default("HCHC Executive Portal"),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [index("portal_meetings_active_start_idx").on(table.active, table.startsAt)]);

export const meetingRsvpsTable = pgTable("meeting_rsvps", {
  id: uuid("id").defaultRandom().primaryKey(),
  meetingId: uuid("meeting_id").notNull().references(() => portalMeetingsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["attending", "declined"] }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  uniqueIndex("meeting_rsvps_meeting_user_unique").on(table.meetingId, table.userId),
  index("meeting_rsvps_user_status_idx").on(table.userId, table.status),
]);

export const portalAnnouncementsTable = pgTable("portal_announcements", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  category: text("category").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [index("portal_announcements_active_published_idx").on(table.active, table.publishedAt)]);

export const announcementReadsTable = pgTable("announcement_reads", {
  id: uuid("id").defaultRandom().primaryKey(),
  announcementId: uuid("announcement_id").notNull().references(() => portalAnnouncementsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("announcement_reads_announcement_user_unique").on(table.announcementId, table.userId)]);

export const portalOpportunitiesTable = pgTable("portal_opportunities", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  department: text("department").notNull(),
  location: text("location").notNull(),
  closesAt: timestamp("closes_at", { withTimezone: true }),
  status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [index("portal_opportunities_status_close_idx").on(table.status, table.closesAt)]);

export const opportunityApplicationsTable = pgTable("opportunity_applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  opportunityId: uuid("opportunity_id").notNull().references(() => portalOpportunitiesTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["applied", "withdrawn"] }).notNull().default("applied"),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  uniqueIndex("opportunity_applications_opportunity_user_unique").on(table.opportunityId, table.userId),
  index("opportunity_applications_user_status_idx").on(table.userId, table.status),
]);

export const insertTrainingCourseSchema = createInsertSchema(trainingCoursesTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertTrainingProgressSchema = createInsertSchema(trainingProgressTable).omit({ id: true, updatedAt: true });
export const insertPortalMeetingSchema = createInsertSchema(portalMeetingsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertMeetingRsvpSchema = createInsertSchema(meetingRsvpsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertPortalAnnouncementSchema = createInsertSchema(portalAnnouncementsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertAnnouncementReadSchema = createInsertSchema(announcementReadsTable).omit({ id: true, readAt: true });
export const insertPortalOpportunitySchema = createInsertSchema(portalOpportunitiesTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertOpportunityApplicationSchema = createInsertSchema(opportunityApplicationsTable).omit({ id: true, createdAt: true, updatedAt: true });

export type TrainingCourse = typeof trainingCoursesTable.$inferSelect;
export type TrainingProgress = typeof trainingProgressTable.$inferSelect;
export type PortalMeeting = typeof portalMeetingsTable.$inferSelect;
export type MeetingRsvp = typeof meetingRsvpsTable.$inferSelect;
export type PortalAnnouncement = typeof portalAnnouncementsTable.$inferSelect;
export type PortalOpportunity = typeof portalOpportunitiesTable.$inferSelect;
export type OpportunityApplication = typeof opportunityApplicationsTable.$inferSelect;
export type InsertTrainingCourse = z.infer<typeof insertTrainingCourseSchema>;