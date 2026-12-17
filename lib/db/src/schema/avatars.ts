import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { portalUsersTable } from "./users";

export const avatarAgentsTable = pgTable("avatar_agents", {
  id: uuid("id").defaultRandom().primaryKey(), identity: text("identity").notNull().unique(), title: text("title").notNull(),
  sourceMetadata: jsonb("source_metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const avatarAssetsTable = pgTable("avatar_assets", {
  id: uuid("id").defaultRandom().primaryKey(), avatarAgentId: uuid("avatar_agent_id").notNull().references(() => avatarAgentsTable.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(), mediaType: text("media_type").notNull(),
  objectPath: text("object_path"),
  sizeBytes: text("size_bytes"),
  checksumSha256: text("checksum_sha256"),
  assetKey: text("asset_key"),
  version: integer("version").notNull().default(1),
  status: text("status", { enum: ["pending", "active", "superseded"] }).notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  supersededAt: timestamp("superseded_at", { withTimezone: true }),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
}, (table) => [
  uniqueIndex("avatar_assets_object_path_idx").on(table.objectPath),
  uniqueIndex("avatar_assets_agent_key_version_idx").on(table.avatarAgentId, table.assetKey, table.version),
  uniqueIndex("avatar_assets_active_key_idx")
    .on(table.avatarAgentId, table.assetKey)
    .where(sql`${table.status} = 'active' and ${table.assetKey} is not null`),
  index("avatar_assets_agent_idx").on(table.avatarAgentId),
]);
export const avatarAssignmentsTable = pgTable("avatar_assignments", {
  id: uuid("id").defaultRandom().primaryKey(), avatarAgentId: uuid("avatar_agent_id").notNull().references(() => avatarAgentsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }), assignedByUserId: uuid("assigned_by_user_id").notNull().references(() => portalUsersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("avatar_assignments_user_idx").on(table.userId)]);
export const insertAvatarAgentSchema = createInsertSchema(avatarAgentsTable).omit({ id: true, createdAt: true });
export const insertAvatarAssetSchema = createInsertSchema(avatarAssetsTable).omit({ id: true });
export const insertAvatarAssignmentSchema = createInsertSchema(avatarAssignmentsTable).omit({ id: true, createdAt: true });
export type AvatarAgent = typeof avatarAgentsTable.$inferSelect;
export type AvatarAsset = typeof avatarAssetsTable.$inferSelect;
export type AvatarAssignment = typeof avatarAssignmentsTable.$inferSelect;
export type InsertAvatarAgent = z.infer<typeof insertAvatarAgentSchema>;