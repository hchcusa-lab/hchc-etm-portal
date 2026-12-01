import { createInsertSchema } from "drizzle-zod";
import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { z } from "zod/v4";
import { portalUsersTable } from "./users";

export const appUpdatesTable = pgTable("app_updates", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  details: text("details"),
  link: text("link"),
  deploymentId: text("deployment_id").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  publishedBy: uuid("published_by").notNull().references(() => portalUsersTable.id, { onDelete: "restrict" }),
}, (table) => [
  index("app_updates_published_idx").on(table.publishedAt),
  index("app_updates_deployment_idx").on(table.deploymentId, table.publishedAt),
]);

export const updateReadsTable = pgTable("update_reads", {
  userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  updateId: uuid("update_id").notNull().references(() => appUpdatesTable.id, { onDelete: "cascade" }),
  readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("update_reads_user_update_idx").on(table.userId, table.updateId),
  index("update_reads_user_read_idx").on(table.userId, table.readAt),
]);

export const updateEmailBatchesTable = pgTable("update_email_batches", {
  id: uuid("id").defaultRandom().primaryKey(),
  updateId: uuid("update_id").notNull().references(() => appUpdatesTable.id, { onDelete: "cascade" }),
  publishedBy: uuid("published_by").notNull().references(() => portalUsersTable.id, { onDelete: "restrict" }),
  status: text("status", { enum: ["queued", "sending", "completed"] }).notNull().default("queued"),
  recipientCount: integer("recipient_count").notNull().default(0),
  sentCount: integer("sent_count").notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  index("update_email_batches_update_idx").on(table.updateId, table.createdAt),
]);

export const updateEmailDeliveriesTable = pgTable("update_email_deliveries", {
  id: uuid("id").defaultRandom().primaryKey(),
  batchId: uuid("batch_id").notNull().references(() => updateEmailBatchesTable.id, { onDelete: "cascade" }),
  recipientUserId: uuid("recipient_user_id").references(() => portalUsersTable.id, { onDelete: "set null" }),
  status: text("status", { enum: ["queued", "sent", "failed", "skipped"] }).notNull().default("queued"),
  providerMessageId: text("provider_message_id"),
  failureCode: text("failure_code"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("update_email_deliveries_batch_recipient_idx").on(table.batchId, table.recipientUserId),
  index("update_email_deliveries_batch_status_idx").on(table.batchId, table.status),
]);

export const insertAppUpdateSchema = createInsertSchema(appUpdatesTable).omit({ id: true, publishedAt: true });
export type AppUpdate = typeof appUpdatesTable.$inferSelect;
export type UpdateRead = typeof updateReadsTable.$inferSelect;
export type UpdateEmailBatch = typeof updateEmailBatchesTable.$inferSelect;
export type UpdateEmailDelivery = typeof updateEmailDeliveriesTable.$inferSelect;
export type InsertAppUpdate = z.infer<typeof insertAppUpdateSchema>;
