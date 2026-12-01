import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { portalUsersTable } from "./users";
import { courseCohortsTable } from "./courseCohorts";

const auditMetadata = jsonb("metadata").$type<Record<string, unknown>>().notNull().default({});
export const intakeSubmissionsTable = pgTable("intake_submissions", {
  id: uuid("id").defaultRandom().primaryKey(), applicantEmail: text("applicant_email").notNull(),
  formType: text("form_type", { enum: ["executive_team", "cna", "cpr", "instructor"] }).notNull().default("executive_team"),
  externalSubmissionId: text("external_submission_id"),
  status: text("status", { enum: ["submitted", "reviewing", "approved", "rejected"] }).notNull().default("submitted"),
  data: auditMetadata, reviewedByUserId: uuid("reviewed_by_user_id").references(() => portalUsersTable.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("intake_external_submission_idx").on(table.formType, table.externalSubmissionId)]);
export const invitationsTable = pgTable("invitations", {
  id: uuid("id").defaultRandom().primaryKey(), email: text("email").notNull(), tokenHash: text("token_hash").notNull().unique(),
  intakeSubmissionId: uuid("intake_submission_id").references(() => intakeSubmissionsTable.id),
  role: text("role", { enum: ["admin", "etm"] }).notNull().default("etm"), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  redeemedByUserId: uuid("redeemed_by_user_id").references(() => portalUsersTable.id),
  createdByUserId: uuid("created_by_user_id").references(() => portalUsersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("invitation_intake_submission_idx").on(table.intakeSubmissionId)]);
export const invitationDeliveriesTable = pgTable("invitation_deliveries", {
  id: uuid("id").defaultRandom().primaryKey(),
  invitationId: uuid("invitation_id").notNull().references(() => invitationsTable.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  status: text("status", { enum: ["pending", "sent", "failed", "delivered", "bounced", "suppressed"] }).notNull().default("pending"),
  providerMessageId: text("provider_message_id"),
  failureCode: text("failure_code"),
  failureMessage: text("failure_message"),
  attemptCount: integer("attempt_count").notNull().default(0),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  tokenCiphertext: text("token_ciphertext"),
  tokenIv: text("token_iv"),
  tokenTag: text("token_tag"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  lastProviderEventAt: timestamp("last_provider_event_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("invitation_delivery_invitation_idx").on(table.invitationId),
  index("invitation_delivery_retry_idx").on(table.status, table.nextAttemptAt),
  index("invitation_delivery_provider_message_idx").on(table.provider, table.providerMessageId),
]);
export const invitationDeliveryEventsTable = pgTable("invitation_delivery_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  deliveryId: uuid("delivery_id").notNull().references(() => invitationDeliveriesTable.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  providerEventId: text("provider_event_id").notNull(),
  providerMessageId: text("provider_message_id").notNull(),
  status: text("status", { enum: ["delivered", "bounced", "suppressed"] }).notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("invitation_delivery_events_provider_event_idx").on(table.provider, table.providerEventId),
  index("invitation_delivery_events_delivery_idx").on(table.deliveryId, table.occurredAt),
]);
export const assignmentsTable = pgTable("assignments", {
  id: uuid("id").defaultRandom().primaryKey(), userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(), status: text("status", { enum: ["assigned", "in_progress", "completed"] }).notNull().default("assigned"),
  dueAt: timestamp("due_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});
export const complianceRecordsTable = pgTable("compliance_records", {
  id: uuid("id").defaultRandom().primaryKey(), userId: uuid("user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  requirement: text("requirement").notNull(), status: text("status", { enum: ["pending", "complete", "expired"] }).notNull().default("pending"),
  completedAt: timestamp("completed_at", { withTimezone: true }), expiresAt: timestamp("expires_at", { withTimezone: true }),
});
export const documentUploadGrantsTable = pgTable("document_upload_grants", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerUserId: uuid("owner_user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  objectPath: text("object_path").notNull().unique(),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  sizeBytes: text("size_bytes").notNull(),
  status: text("status", { enum: ["pending", "uploading", "uploaded", "finalized", "failed", "expired"] }).notNull().default("pending"),
  contentSha256: text("content_sha256"),
  validationCode: text("validation_code"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
  finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("document_upload_grants_owner_status_idx").on(table.ownerUserId, table.status),
  index("document_upload_grants_expiry_idx").on(table.status, table.expiresAt),
]);
export const documentsTable = pgTable("documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerUserId: uuid("owner_user_id").notNull().references(() => portalUsersTable.id, { onDelete: "cascade" }),
  intakeSubmissionId: uuid("intake_submission_id").references(() => intakeSubmissionsTable.id),
  uploadGrantId: uuid("upload_grant_id").references(() => documentUploadGrantsTable.id),
  objectPath: text("object_path").notNull().unique(),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  sizeBytes: text("size_bytes").notNull(),
  status: text("status", { enum: ["quarantined", "approved", "rejected"] }).notNull().default("quarantined"),
  contentSha256: text("content_sha256"),
  validationCode: text("validation_code").notNull().default("verified"),
  reviewedByUserId: uuid("reviewed_by_user_id").references(() => portalUsersTable.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewNote: text("review_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  uniqueIndex("documents_upload_grant_idx").on(table.uploadGrantId),
  index("documents_owner_status_idx").on(table.ownerUserId, table.status),
  index("documents_review_queue_idx").on(table.status, table.createdAt),
]);
/**
 * Policy files are deliberately separate from candidate documents.  Candidate
 * uploads retain their quarantine/review lifecycle; policy versions are
 * organization-published, append-only records.
 */
export const signablePoliciesTable = pgTable("signable_policies", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const signablePolicyVersionsTable = pgTable("signable_policy_versions", {
  id: uuid("id").defaultRandom().primaryKey(),
  policyId: uuid("policy_id").notNull().references(() => signablePoliciesTable.id, { onDelete: "restrict" }),
  version: integer("version").notNull(),
  fileName: text("file_name").notNull(),
  objectPath: text("object_path").notNull().unique(),
  contentSha256: text("content_sha256").notNull(),
  sizeBytes: text("size_bytes").notNull(),
  consentText: text("consent_text").notNull(),
  consentVersion: text("consent_version").notNull(),
  publishedByUserId: uuid("published_by_user_id").notNull().references(() => portalUsersTable.id, { onDelete: "restrict" }),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("signable_policy_versions_policy_version_idx").on(table.policyId, table.version),
  index("signable_policy_versions_policy_published_idx").on(table.policyId, table.publishedAt),
]);
// Assignment is mutable, but published document versions and signature evidence are not.
// No row means all members, preserving the pre-assignment publication behavior.
export const policyAssignmentsTable = pgTable("policy_assignments", {
  policyVersionId: uuid("policy_version_id").primaryKey().references(() => signablePolicyVersionsTable.id, { onDelete: "restrict" }),
  audience: text("audience", { enum: ["all", "cohort", "selected"] }).notNull(),
  cohortId: uuid("cohort_id").references(() => courseCohortsTable.id, { onDelete: "restrict" }),
  memberIds: uuid("member_ids").array().notNull().default([]),
});
export const insertPolicyAssignmentSchema = createInsertSchema(policyAssignmentsTable);
export type PolicyAssignment = typeof policyAssignmentsTable.$inferSelect;

export const policySignaturesTable = pgTable("policy_signatures", {
  id: uuid("id").defaultRandom().primaryKey(),
  policyVersionId: uuid("policy_version_id").notNull().references(() => signablePolicyVersionsTable.id, { onDelete: "restrict" }),
  signerUserId: uuid("signer_user_id").notNull().references(() => portalUsersTable.id, { onDelete: "restrict" }),
  signerVerifiedEmail: text("signer_verified_email").notNull(),
  signatureType: text("signature_type", { enum: ["typed", "drawn"] }).notNull(),
  /** A typed signature is retained for evidence. Drawn strokes live privately in object storage. */
  typedSignature: text("typed_signature"),
  signatureObjectPath: text("signature_object_path"),
  signatureSha256: text("signature_sha256").notNull(),
  consentText: text("consent_text").notNull(),
  consentVersion: text("consent_version").notNull(),
  signedAt: timestamp("signed_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("policy_signatures_version_signer_idx").on(table.policyVersionId, table.signerUserId),
  index("policy_signatures_signer_signed_idx").on(table.signerUserId, table.signedAt),
]);
export const insertIntakeSubmissionSchema = createInsertSchema(intakeSubmissionsTable).omit({ id: true, createdAt: true });
export const insertInvitationSchema = createInsertSchema(invitationsTable).omit({ id: true, createdAt: true, consumedAt: true });
export const insertInvitationDeliverySchema = createInsertSchema(invitationDeliveriesTable).omit({ id: true, createdAt: true });
export const insertInvitationDeliveryEventSchema = createInsertSchema(invitationDeliveryEventsTable).omit({ id: true, createdAt: true });
export const insertAssignmentSchema = createInsertSchema(assignmentsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type IntakeSubmission = typeof intakeSubmissionsTable.$inferSelect;
export type Invitation = typeof invitationsTable.$inferSelect;
export type InvitationDelivery = typeof invitationDeliveriesTable.$inferSelect;
export type InvitationDeliveryEvent = typeof invitationDeliveryEventsTable.$inferSelect;
export type Assignment = typeof assignmentsTable.$inferSelect;
export type ComplianceRecord = typeof complianceRecordsTable.$inferSelect;
export type DocumentUploadGrant = typeof documentUploadGrantsTable.$inferSelect;
export type Document = typeof documentsTable.$inferSelect;
export type SignablePolicy = typeof signablePoliciesTable.$inferSelect;
export type SignablePolicyVersion = typeof signablePolicyVersionsTable.$inferSelect;
export type PolicySignature = typeof policySignaturesTable.$inferSelect;
export type InsertIntakeSubmission = z.infer<typeof insertIntakeSubmissionSchema>;