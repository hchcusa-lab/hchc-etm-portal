import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db, policyAssignmentsTable, policySignaturesTable, portalUsersTable, courseCohortsTable, signablePolicyVersionsTable, auditEventsTable } from "@workspace/db";
import type { PolicyAssignmentInput } from "@workspace/api-zod";

export const allMembers: PolicyAssignmentInput = { audience: "all", cohortId: null, memberIds: [] };
export type PolicyTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Keep every member-facing entry point on the same assignment predicate.
export function assignedPolicy(versionId: SQL, userId: string): SQL {
  return sql`(
    not exists (select 1 from policy_assignments a where a.policy_version_id = ${versionId})
    or exists (select 1 from policy_assignments a where a.policy_version_id = ${versionId} and (
      a.audience = 'all'
      or (a.audience = 'selected' and ${userId}::uuid = any(a.member_ids))
      or (a.audience = 'cohort' and exists (
        select 1 from course_enrollments e where e.cohort_id = a.cohort_id
        and e.user_id = ${userId} and e.status = 'active'
      ))
    ))
  )`;
}

export function signedPolicy(versionId: SQL, userId: string): SQL {
  return sql`exists (select 1 from ${policySignaturesTable}
    where ${policySignaturesTable.policyVersionId} = ${versionId}
    and ${policySignaturesTable.signerUserId} = ${userId})`;
}

export async function readPolicyAssignment(versionId: string, tx: PolicyTransaction | typeof db = db): Promise<PolicyAssignmentInput> {
  const [row] = await tx.select().from(policyAssignmentsTable).where(eq(policyAssignmentsTable.policyVersionId, versionId));
  return row ? { audience: row.audience, cohortId: row.cohortId, memberIds: row.memberIds } : allMembers;
}

export async function validatePolicyAssignment(input: PolicyAssignmentInput): Promise<boolean> {
  if (input.audience === "all") return input.cohortId === null && input.memberIds.length === 0;
  if (input.audience === "cohort") {
    if (!input.cohortId || input.memberIds.length) return false;
    const [cohort] = await db.select({ id: courseCohortsTable.id }).from(courseCohortsTable).where(eq(courseCohortsTable.id, input.cohortId));
    return Boolean(cohort);
  }
  // An empty selected list explicitly removes every unsigned member's access.
  if (input.cohortId !== null || new Set(input.memberIds).size !== input.memberIds.length) return false;
  if (!input.memberIds.length) return true;
  const members = await db.select({ id: portalUsersTable.id }).from(portalUsersTable)
    .where(and(inArray(portalUsersTable.id, input.memberIds), eq(portalUsersTable.status, "active")));
  return members.length === input.memberIds.length;
}

export async function writePolicyAssignment(tx: PolicyTransaction, versionId: string, input: PolicyAssignmentInput) {
  await tx.insert(policyAssignmentsTable).values({ policyVersionId: versionId, ...input })
    .onConflictDoUpdate({ target: policyAssignmentsTable.policyVersionId, set: input });
}

export async function replacePolicyAssignment(tx: PolicyTransaction, versionId: string, input: PolicyAssignmentInput, actorUserId: string): Promise<boolean> {
  const [version] = await tx.select({ id: signablePolicyVersionsTable.id }).from(signablePolicyVersionsTable).where(eq(signablePolicyVersionsTable.id, versionId)).for("update");
  if (!version) return false;
  const previous = await readPolicyAssignment(version.id, tx);
  await writePolicyAssignment(tx, version.id, input);
  await tx.insert(auditEventsTable).values({
    actorUserId, action: "policy_assignment_replaced", entityType: "policy_version", entityId: version.id,
    metadata: { previous, assignment: input },
  });
  return true;
}
