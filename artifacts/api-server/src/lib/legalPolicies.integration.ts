// Synthetic development-only evidence checks; no external messages are sent.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db, pool, portalUsersTable, invitationsTable, legalPolicyAcceptancesTable, auditEventsTable } from "@workspace/db";
import { AcceptLegalPoliciesBody, RedeemInvitationBody, GetMyLegalPolicyStatusResponse } from "@workspace/api-zod";
import { currentLegalPolicies } from "./legalPolicyCatalog";
import { getLegalPolicyStatus, needsLegalPolicyReview, recordLegalPolicyAcceptance, StalePolicyReleaseError } from "./legalPolicies";

if (process.env.NODE_ENV === "production") throw new Error("Evidence checks must not run in production.");

test("policy evidence is identity-bound, transactional, idempotent and version-specific", async () => {
  const run = randomUUID();
  const [user] = await db.insert(portalUsersTable).values({
    clerkUserId: `synthetic_policy_${run}`, verifiedEmail: `synthetic-policy-${run}@example.com`, role: "etm", status: "active",
  }).returning();
  let invitationId: string | undefined;
  try {
    const [invitation] = await db.insert(invitationsTable).values({
      email: user.verifiedEmail, tokenHash: run, expiresAt: new Date(Date.now() + 60_000),
    }).returning();
    invitationId = invitation.id;
    const input = { versionIds: currentLegalPolicies.map(policy => policy.id), acceptTerms: true, acceptAcceptableUse: true, acknowledgePrivacy: true };
    assert.equal(AcceptLegalPoliciesBody.safeParse(input).success, true);
    for (const field of ["acceptTerms", "acceptAcceptableUse", "acknowledgePrivacy"]) {
      assert.equal(AcceptLegalPoliciesBody.safeParse({ ...input, [field]: false }).success, false);
      assert.equal(AcceptLegalPoliciesBody.safeParse({ ...input, [field]: undefined }).success, false);
    }
    assert.equal(RedeemInvitationBody.safeParse({ token: "x".repeat(43) }).success, false);
    assert.equal(RedeemInvitationBody.safeParse({ ...input, token: "x".repeat(43) }).success, true);
    assert.equal(await needsLegalPolicyReview(user), true);
    assert.equal((await getLegalPolicyStatus(user)).receipts.length, 0);
    await assert.rejects(db.transaction(tx => recordLegalPolicyAcceptance(tx, user, ["old-version"], invitation.id)), StalePolicyReleaseError);
    await assert.rejects(db.transaction(async tx => {
      await recordLegalPolicyAcceptance(tx, user, input.versionIds, invitation.id);
      throw new Error("Rollback synthetic activation");
    }), /Rollback synthetic activation/);
    assert.equal((await getLegalPolicyStatus(user)).receipts.length, 0);
    await Promise.all([0, 1].map(() => db.transaction(tx => recordLegalPolicyAcceptance(tx, user, input.versionIds, invitation.id))));
    const status = await getLegalPolicyStatus(user);
    GetMyLegalPolicyStatusResponse.parse(status);
    assert.equal(status.requiresReview, false);
    assert.equal(status.receipts.length, 3);
    assert.equal(new Set(status.receipts.map(receipt => +receipt.recordedAt)).size, 1);
    assert.ok(status.receipts.every(receipt => receipt.source === "invitation" && receipt.invitationId === invitation.id && receipt.clerkUserId === user.clerkUserId));
    const [receipt] = await db.select().from(legalPolicyAcceptancesTable).where(eq(legalPolicyAcceptancesTable.userId, user.id));
    assert.deepEqual(Object.keys(receipt.requestContext).sort(), ["channel", "requestId"]);
    const events = await db.select().from(auditEventsTable).where(eq(auditEventsTable.actorUserId, user.id));
    assert.equal(events.length, 3);
    assert.equal(events.filter(event => event.action === "privacy_notice_acknowledged").length, 1);
    await db.transaction(tx => recordLegalPolicyAcceptance(tx, user, input.versionIds, null));
    assert.equal((await getLegalPolicyStatus(user)).receipts.length, 3);
    const relinkedUser = { ...user, clerkUserId: `relinked_${run}` };
    assert.equal(await needsLegalPolicyReview(relinkedUser), true);
    assert.equal((await getLegalPolicyStatus(relinkedUser)).requiresReview, true);
    await db.transaction(tx => recordLegalPolicyAcceptance(tx, relinkedUser, input.versionIds, null));
    assert.equal(await needsLegalPolicyReview(relinkedUser), false);
    assert.equal((await getLegalPolicyStatus(relinkedUser)).receipts.length, 6);
  } finally {
    await db.delete(auditEventsTable).where(eq(auditEventsTable.actorUserId, user.id));
    await db.delete(legalPolicyAcceptancesTable).where(eq(legalPolicyAcceptancesTable.userId, user.id));
    if (invitationId) await db.delete(invitationsTable).where(inArray(invitationsTable.id, [invitationId]));
    await db.delete(portalUsersTable).where(eq(portalUsersTable.id, user.id));
    await pool.end();
  }
});
