// Development-only verification; the transaction is always rolled back, including
// immutable signature fixtures, so existing records and evidence are untouched.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { and, eq, or, sql } from "drizzle-orm";
import { db, pool, portalUsersTable, signablePoliciesTable, signablePolicyVersionsTable, policySignaturesTable, auditEventsTable, courseCohortsTable, courseEnrollmentsTable } from "@workspace/db";
import { SetAdminPolicyAssignmentBody } from "@workspace/api-zod";
import { allMembers, assignedPolicy, signedPolicy, readPolicyAssignment, replacePolicyAssignment, validatePolicyAssignment } from "./policyAssignments";

if (process.env.NODE_ENV === "production") throw new Error("Policy assignment verification must not run in production.");

test("policy audiences restrict lists, signing and downloads without mutating completed evidence", async () => {
  const rollback = new Error("ROLLBACK_SYNTHETIC_POLICY_CHECKS");
  try {
    await assert.rejects(db.transaction(async tx => {
      const run = randomUUID();
      const [admin, member, other] = await tx.insert(portalUsersTable).values([0, 1, 2].map(i => ({
        clerkUserId: `policy-check-${run}-${i}`, verifiedEmail: `policy-check-${run}-${i}@example.com`,
        role: i === 0 ? "admin" as const : "etm" as const, status: "active" as const,
      }))).returning();
      const [policy] = await tx.insert(signablePoliciesTable).values({ slug: `check-${run}`, title: "Synthetic policy" }).returning();
      const [version] = await tx.insert(signablePolicyVersionsTable).values({
        policyId: policy.id, version: 1, fileName: "synthetic.pdf", objectPath: `/objects/policies/${randomUUID()}`,
        contentSha256: "a".repeat(64), sizeBytes: "100", consentText: "Synthetic consent", consentVersion: "v1", publishedByUserId: admin.id,
      }).returning();
      const visible = async (id: string, evidence = false) => {
        const assigned = assignedPolicy(sql`${signablePolicyVersionsTable.id}`, id);
        return (await tx.select({ id: signablePolicyVersionsTable.id }).from(signablePolicyVersionsTable).where(and(
          eq(signablePolicyVersionsTable.id, version.id),
          evidence ? or(assigned, signedPolicy(sql`${signablePolicyVersionsTable.id}`, id)) : assigned,
        ))).length > 0;
      };
      assert.deepEqual(await readPolicyAssignment(version.id, tx), allMembers);
      assert.equal(await visible(member.id), true, "legacy policy is still assigned to everyone");
      await replacePolicyAssignment(tx, version.id, { audience: "selected", cohortId: null, memberIds: [member.id] }, admin.id);
      assert.equal(await visible(member.id), true);
      assert.equal(await visible(other.id), false, "unselected member cannot list, sign or download");
      const [signature] = await tx.insert(policySignaturesTable).values({
        policyVersionId: version.id, signerUserId: member.id, signerVerifiedEmail: member.verifiedEmail,
        signatureType: "typed", typedSignature: "Synthetic Signer", signatureSha256: "b".repeat(64),
        consentText: version.consentText, consentVersion: version.consentVersion,
      }).returning();
      const removeEveryone = { audience: "selected" as const, cohortId: null, memberIds: [] };
      await replacePolicyAssignment(tx, version.id, removeEveryone, admin.id);
      assert.equal(await visible(member.id), false, "removal blocks assigned list and signing");
      assert.equal(await visible(member.id, true), true, "original PDF remains accessible to its signer");
      assert.equal(await visible(other.id, true), false, "evidence exception does not leak another person's PDF");
      const [unchanged] = await tx.select().from(policySignaturesTable).where(eq(policySignaturesTable.id, signature.id));
      assert.deepEqual(unchanged, signature, "removal leaves every evidence field unchanged");
      await assert.rejects(tx.transaction(nested => nested.update(policySignaturesTable).set({ typedSignature: "Changed" }).where(eq(policySignaturesTable.id, signature.id))), "database still rejects signature edits");
      const [cohort] = await tx.insert(courseCohortsTable).values({
        title: "Synthetic cohort", offeringSlug: "cna-course", timezone: "America/Denver", instructorId: "synthetic",
        sessions: [], capacity: 8, status: "open",
      }).returning();
      await replacePolicyAssignment(tx, version.id, { audience: "cohort", cohortId: cohort.id, memberIds: [] }, admin.id);
      assert.equal(await visible(other.id), false);
      const [enrollment] = await tx.insert(courseEnrollmentsTable).values({ cohortId: cohort.id, userId: other.id }).returning();
      assert.equal(await visible(other.id), true, "future enrollment receives cohort assignment automatically");
      await tx.update(courseEnrollmentsTable).set({ status: "cancelled" }).where(eq(courseEnrollmentsTable.id, enrollment.id));
      assert.equal(await visible(other.id), false, "cancelled enrollment loses unsigned access");
      await replacePolicyAssignment(tx, version.id, allMembers, admin.id);
      assert.equal(await visible(other.id), true, "administrator can restore all-member access");
      const events = await tx.select().from(auditEventsTable).where(eq(auditEventsTable.entityId, version.id));
      assert.equal(events.length, 4);
      assert.deepEqual(events[1].metadata.previous, { audience: "selected", cohortId: null, memberIds: [member.id] });
      assert.deepEqual(events[1].metadata.assignment, removeEveryone);
      assert.equal(await replacePolicyAssignment(tx, randomUUID(), allMembers, admin.id), false);
      throw rollback;
    }), error => error === rollback);
    assert.equal(SetAdminPolicyAssignmentBody.safeParse({ audience: "selected", cohortId: null, memberIds: ["invalid"] }).success, false);
    assert.equal(await validatePolicyAssignment({ audience: "all", cohortId: randomUUID(), memberIds: [] }), false);
    assert.equal(await validatePolicyAssignment({ audience: "cohort", cohortId: null, memberIds: [] }), false);
    const unknown = randomUUID();
    assert.equal(await validatePolicyAssignment({ audience: "selected", cohortId: null, memberIds: [unknown, unknown] }), false);
    assert.equal(await validatePolicyAssignment({ audience: "selected", cohortId: null, memberIds: [unknown] }), false);
  } finally { await pool.end(); }
});
