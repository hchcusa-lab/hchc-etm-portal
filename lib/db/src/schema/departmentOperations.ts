import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { portalUsersTable } from "./users";

export const departmentAutonomyLevels = [
  "observe",
  "recommend",
  "draft",
  "execute_internal",
  "execute_external_approval",
  "restricted",
] as const;
export type DepartmentAutonomyLevel = (typeof departmentAutonomyLevels)[number];

export const departmentStatuses = ["draft", "active", "paused", "archived"] as const;
export const blueprintStatuses = ["draft", "approved", "active", "archived"] as const;
export const workItemStatuses = ["queued", "in_progress", "blocked", "completed", "needs_approval", "rejected", "overdue"] as const;
export const approvalStatuses = ["pending", "approved", "rejected", "expired", "locked"] as const;
export const departmentActionTypes = [
  "general",
  "internal_finance",
  "external_communication",
  "financial_transaction",
  "access_change",
  "regulated_submission",
  "deletion",
  "sensitive_record_access",
] as const;
export type DepartmentActionType = (typeof departmentActionTypes)[number];

export const blueprintSectionSchema = z.object({
  key: z.string().min(1).max(80),
  name: z.string().min(1).max(160),
  summary: z.string().min(1).max(4000),
  responsibilities: z.array(z.string().min(1).max(500)).max(30),
  controls: z.array(z.string().min(1).max(500)).max(30),
  reports: z.array(z.string().min(1).max(300)).max(30),
});
export const blueprintPayloadSchema = z.object({
  mission: z.string().min(1).max(5000),
  authority: z.array(z.string().min(1).max(500)).max(30),
  scope: z.array(z.string().min(1).max(500)).max(40),
  sections: z.array(blueprintSectionSchema).min(1).max(30),
  policies: z.array(z.string().min(1).max(300)).max(40),
  complianceCalendar: z.object({
    weekly: z.array(z.string().min(1).max(300)).max(20),
    monthly: z.array(z.string().min(1).max(300)).max(20),
    quarterly: z.array(z.string().min(1).max(300)).max(20),
    annually: z.array(z.string().min(1).max(300)).max(20),
  }),
  kpis: z.array(z.string().min(1).max(300)).max(40),
  risks: z.array(z.string().min(1).max(500)).max(30),
  roadmap: z.array(z.object({
    period: z.string().min(1).max(80),
    outcomes: z.array(z.string().min(1).max(500)).max(20),
  })).max(20),
  entities: z.array(z.string().min(1).max(200)).max(30),
});
export type BlueprintPayload = z.infer<typeof blueprintPayloadSchema>;

export const departmentAgentsTable = pgTable("department_agents", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  status: text("status", { enum: departmentStatuses }).notNull().default("draft"),
  autonomyLevel: text("autonomy_level", { enum: departmentAutonomyLevels }).notNull().default("recommend"),
  activeBlueprintVersionId: uuid("active_blueprint_version_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  index("department_agents_status_idx").on(table.status),
]);

export const departmentBlueprintVersionsTable = pgTable("department_blueprint_versions", {
  id: uuid("id").defaultRandom().primaryKey(),
  departmentAgentId: uuid("department_agent_id").notNull().references(() => departmentAgentsTable.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  title: text("title").notNull(),
  sourceFileName: text("source_file_name"),
  status: text("status", { enum: blueprintStatuses }).notNull().default("draft"),
  payload: jsonb("payload").$type<BlueprintPayload>().notNull(),
  assumptions: jsonb("assumptions").$type<string[]>().notNull().default([]),
  unresolvedQuestions: jsonb("unresolved_questions").$type<string[]>().notNull().default([]),
  risks: jsonb("risks").$type<string[]>().notNull().default([]),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => portalUsersTable.id),
  approvedByUserId: uuid("approved_by_user_id").references(() => portalUsersTable.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  activatedAt: timestamp("activated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  uniqueIndex("department_blueprint_agent_version_idx").on(table.departmentAgentId, table.version),
  index("department_blueprint_status_idx").on(table.departmentAgentId, table.status),
]);

export const departmentMembershipsTable = pgTable("department_memberships", {
  id: uuid("id").defaultRandom().primaryKey(),
  departmentAgentId: uuid("department_agent_id").notNull().references(() => departmentAgentsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  membershipRole: text("membership_role", { enum: ["lead", "member"] }).notNull().default("member"),
  assignedByUserId: uuid("assigned_by_user_id").notNull().references(() => portalUsersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("department_membership_agent_user_idx").on(table.departmentAgentId, table.userId),
  index("department_membership_user_idx").on(table.userId),
]);

export const departmentToolPoliciesTable = pgTable("department_tool_policies", {
  id: uuid("id").defaultRandom().primaryKey(),
  departmentAgentId: uuid("department_agent_id").notNull().references(() => departmentAgentsTable.id, { onDelete: "cascade" }),
  actionType: text("action_type", { enum: departmentActionTypes }).notNull(),
  label: text("label").notNull(),
  description: text("description").notNull().default(""),
  minimumAutonomy: text("minimum_autonomy", { enum: departmentAutonomyLevels }).notNull().default("recommend"),
  requiresApproval: boolean("requires_approval").notNull().default(false),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  uniqueIndex("department_tool_policy_agent_action_idx").on(table.departmentAgentId, table.actionType),
]);

export const departmentWorkItemsTable = pgTable("department_work_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  departmentAgentId: uuid("department_agent_id").notNull().references(() => departmentAgentsTable.id, { onDelete: "cascade" }),
  blueprintVersionId: uuid("blueprint_version_id").references(() => departmentBlueprintVersionsTable.id),
  assignedToUserId: uuid("assigned_to_user_id").references(() => portalUsersTable.id, { onDelete: "set null" }),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => portalUsersTable.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  sourceSection: text("source_section"),
  status: text("status", { enum: workItemStatuses }).notNull().default("queued"),
  actionType: text("action_type", { enum: departmentActionTypes }).notNull().default("general"),
  priority: text("priority", { enum: ["low", "normal", "high", "urgent"] }).notNull().default("normal"),
  dueAt: timestamp("due_at", { withTimezone: true }),
  completionEvidence: jsonb("completion_evidence").$type<Record<string, unknown>[]>().notNull().default([]),
  blockedReason: text("blocked_reason"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  index("department_work_items_agent_status_idx").on(table.departmentAgentId, table.status),
  index("department_work_items_assignee_status_idx").on(table.assignedToUserId, table.status),
  index("department_work_items_due_idx").on(table.status, table.dueAt),
]);

export const departmentApprovalsTable = pgTable("department_approvals", {
  id: uuid("id").defaultRandom().primaryKey(),
  departmentAgentId: uuid("department_agent_id").notNull().references(() => departmentAgentsTable.id, { onDelete: "cascade" }),
  workItemId: uuid("work_item_id").notNull().references(() => departmentWorkItemsTable.id, { onDelete: "cascade" }),
  requestedByUserId: uuid("requested_by_user_id").notNull().references(() => portalUsersTable.id),
  approvedByUserId: uuid("approved_by_user_id").references(() => portalUsersTable.id),
  actionType: text("action_type", { enum: departmentActionTypes }).notNull(),
  status: text("status", { enum: approvalStatuses }).notNull().default("pending"),
  requestSummary: text("request_summary").notNull(),
  decisionNote: text("decision_note"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("department_approvals_status_idx").on(table.departmentAgentId, table.status, table.expiresAt),
  index("department_approvals_work_item_idx").on(table.workItemId),
]);

export const insertDepartmentAgentSchema = createInsertSchema(departmentAgentsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertDepartmentBlueprintSchema = createInsertSchema(departmentBlueprintVersionsTable).omit({ id: true, createdAt: true, updatedAt: true, approvedAt: true, activatedAt: true });
export const insertDepartmentMembershipSchema = createInsertSchema(departmentMembershipsTable).omit({ id: true, createdAt: true });
export const insertDepartmentWorkItemSchema = createInsertSchema(departmentWorkItemsTable).omit({ id: true, createdAt: true, updatedAt: true, completedAt: true });

export type DepartmentAgent = typeof departmentAgentsTable.$inferSelect;
export type DepartmentBlueprintVersion = typeof departmentBlueprintVersionsTable.$inferSelect;
export type DepartmentMembership = typeof departmentMembershipsTable.$inferSelect;
export type DepartmentToolPolicy = typeof departmentToolPoliciesTable.$inferSelect;
export type DepartmentWorkItem = typeof departmentWorkItemsTable.$inferSelect;
export type DepartmentApproval = typeof departmentApprovalsTable.$inferSelect;