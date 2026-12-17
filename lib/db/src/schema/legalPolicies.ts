import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { portalUsersTable } from "./users";
import { invitationsTable } from "./workflow";

// Content-addressed snapshots. Application code only inserts and reads these
// tables; changing a release creates a different version, never an overwrite.
export const legalPolicyVersionsTable = pgTable("legal_policy_versions", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  kind: text("kind", { enum: ["acceptance", "acknowledgment"] }).notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  contentSha256: text("content_sha256").notNull(),
  sections: jsonb("sections").$type<{ id: string; title: string; html: string }[]>().notNull(),
}, (table) => [index("legal_policy_versions_slug_idx").on(table.slug)]);

export const legalPolicyAcceptancesTable = pgTable("legal_policy_acceptances", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "restrict" }),
  clerkUserId: text("clerk_user_id").notNull(),
  policyVersionId: text("policy_version_id").notNull().references(() => legalPolicyVersionsTable.id, { onDelete: "restrict" }),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  invitationId: uuid("invitation_id").references(() => invitationsTable.id, { onDelete: "restrict" }),
  source: text("source", { enum: ["invitation", "portal_review"] }).notNull(),
  // No raw IP, user-agent, URL, headers, tokens, or submitted content.
  requestContext: jsonb("request_context").$type<{ requestId: string; channel: "authenticated_web" }>().notNull(),
}, (table) => [
  uniqueIndex("legal_policy_acceptances_member_version_idx").on(table.userId, table.clerkUserId, table.policyVersionId),
  index("legal_policy_acceptances_member_time_idx").on(table.userId, table.recordedAt),
]);

export const insertLegalPolicyVersionSchema = createInsertSchema(legalPolicyVersionsTable);
export const insertLegalPolicyAcceptanceSchema = createInsertSchema(legalPolicyAcceptancesTable).omit({ id: true, recordedAt: true });
export type LegalPolicyVersion = typeof legalPolicyVersionsTable.$inferSelect;
export type LegalPolicyAcceptance = typeof legalPolicyAcceptancesTable.$inferSelect;
