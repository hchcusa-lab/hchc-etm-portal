import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  auditEventsTable, db, legalPolicyAcceptancesTable, legalPolicyVersionsTable,
  type PortalUser, type LegalPolicyVersion,
} from "@workspace/db";
import { currentLegalPolicies, matchesCurrentPolicyRelease, missingLegalPolicyVersions } from "./legalPolicyCatalog";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class StalePolicyReleaseError extends Error {}

function versionView(version: LegalPolicyVersion) {
  return {
    ...version,
    requiresReview: currentLegalPolicies.some(policy => policy.id === version.id && policy.requiresReview),
  };
}

export async function persistLegalPolicyRelease(tx: Transaction) {
  await tx.insert(legalPolicyVersionsTable).values(currentLegalPolicies.map(({ requiresReview: _, ...policy }) => ({
    ...policy, publishedAt: new Date(policy.publishedAt),
  }))).onConflictDoNothing();
}

export async function getLegalPolicyStatus(user: Pick<PortalUser, "id" | "clerkUserId">) {
  const rows = await db.select({ receipt: legalPolicyAcceptancesTable, policy: legalPolicyVersionsTable })
    .from(legalPolicyAcceptancesTable)
    .innerJoin(legalPolicyVersionsTable, eq(legalPolicyVersionsTable.id, legalPolicyAcceptancesTable.policyVersionId))
    .where(eq(legalPolicyAcceptancesTable.userId, user.id))
    .orderBy(desc(legalPolicyAcceptancesTable.recordedAt));
  // An administrator relinking an account cannot transfer another identity's acceptance.
  const missingVersionIds = missingLegalPolicyVersions(rows.filter(row => row.receipt.clerkUserId === user.clerkUserId).map(row => row.policy.id));
  return {
    userId: user.id, requiresReview: missingVersionIds.length > 0,
    policies: currentLegalPolicies, missingVersionIds,
    receipts: rows.map(({ receipt, policy }) => ({
      id: receipt.id, userId: receipt.userId, clerkUserId: receipt.clerkUserId,
      policy: versionView(policy), recordedAt: receipt.recordedAt,
      source: receipt.source, invitationId: receipt.invitationId, requestId: receipt.requestContext.requestId,
    })),
  };
}

export async function needsLegalPolicyReview(user: Pick<PortalUser, "id" | "clerkUserId">) {
  const receipts = await db.select({ versionId: legalPolicyAcceptancesTable.policyVersionId }).from(legalPolicyAcceptancesTable)
    .where(and(
      eq(legalPolicyAcceptancesTable.userId, user.id),
      eq(legalPolicyAcceptancesTable.clerkUserId, user.clerkUserId),
      inArray(legalPolicyAcceptancesTable.policyVersionId, currentLegalPolicies.map(policy => policy.id)),
    ));
  return missingLegalPolicyVersions(receipts.map(receipt => receipt.versionId)).length > 0;
}

// Called inside invitation redemption's transaction, or a standalone review
// transaction. Evidence and its audit event either both commit or neither does.
export async function recordLegalPolicyAcceptance(
  tx: Transaction,
  user: Pick<PortalUser, "id" | "clerkUserId">,
  versionIds: string[],
  invitationId: string | null,
) {
  if (!matchesCurrentPolicyRelease(versionIds)) throw new StalePolicyReleaseError();
  await persistLegalPolicyRelease(tx);
  const source = invitationId ? "invitation" as const : "portal_review" as const;
  const requestContext = { requestId: randomUUID(), channel: "authenticated_web" as const };
  const recordedAt = new Date();
  const receipts = await tx.insert(legalPolicyAcceptancesTable).values(currentLegalPolicies.map(policy => ({
    userId: user.id, clerkUserId: user.clerkUserId, policyVersionId: policy.id,
    source, invitationId, recordedAt, requestContext,
  }))).onConflictDoNothing().returning();
  if (receipts.length > 0) {
    await tx.insert(auditEventsTable).values(receipts.map(receipt => ({
      actorUserId: user.id,
      action: currentLegalPolicies.find(policy => policy.id === receipt.policyVersionId)!.kind === "acknowledgment"
        ? "privacy_notice_acknowledged" : "legal_policy_accepted",
      entityType: "legal_policy_acceptance", entityId: receipt.id,
      metadata: { policyVersionId: receipt.policyVersionId, source, invitationId, requestId: requestContext.requestId },
    })));
  }
}
