import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { portalUsersTable } from "./users";

export const integrationAdaptersTable = pgTable("integration_adapters", {
  id: uuid("id").defaultRandom().primaryKey(),
  provider: text("provider", { enum: ["google_intake", "email", "current_lms", "moodle", "meetings", "messaging", "payroll", "positions", "cna_buddy"] }).notNull().unique(),
  status: text("status", { enum: ["disconnected", "configurable"] }).notNull().default("disconnected"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});
export const auditEventsTable = pgTable("audit_events", {
  id: uuid("id").defaultRandom().primaryKey(), actorUserId: uuid("actor_user_id").references(() => portalUsersTable.id),
  action: text("action").notNull(), entityType: text("entity_type").notNull(), entityId: text("entity_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const insertIntegrationAdapterSchema = createInsertSchema(integrationAdaptersTable).omit({ id: true, updatedAt: true });
export const insertAuditEventSchema = createInsertSchema(auditEventsTable).omit({ id: true, createdAt: true });
export type IntegrationAdapter = typeof integrationAdaptersTable.$inferSelect;
export type AuditEvent = typeof auditEventsTable.$inferSelect;
export type InsertIntegrationAdapter = z.infer<typeof insertIntegrationAdapterSchema>;