import assert from "node:assert/strict";
import test from "node:test";
import { approvalStateAt, canTransitionWorkItem, normalizeEvidence, requiresHumanApproval } from "./departmentOperationsPolicy.ts";

test("high-impact actions always require approval", () => {
  assert.deepEqual(
    requiresHumanApproval({ autonomyLevel: "execute_internal", actionType: "financial_transaction" }),
    { allowed: true, requiresApproval: true, reason: "Human approval is required before this consequential action." },
  );
});

test("restricted agents cannot execute work", () => {
  assert.equal(requiresHumanApproval({ autonomyLevel: "restricted", actionType: "general" }).allowed, false);
  assert.equal(requiresHumanApproval({ autonomyLevel: "recommend", actionType: "general" }).requiresApproval, false);
});

test("work item transitions are explicit and terminal completion is locked", () => {
  assert.equal(canTransitionWorkItem("queued", "in_progress"), true);
  assert.equal(canTransitionWorkItem("completed", "queued"), false);
  assert.equal(canTransitionWorkItem("needs_approval", "completed"), true);
});

test("pending approvals expire while expired approvals remain locked", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  assert.equal(approvalStateAt("pending", new Date("2025-12-31T23:59:00Z"), now), "expired");
  assert.equal(approvalStateAt("expired", new Date("2025-12-31T23:59:00Z"), now), "locked");
  assert.equal(approvalStateAt("approved", new Date("2025-12-31T23:59:00Z"), now), "approved");
});

test("completion evidence accepts bounded scalar records only", () => {
  assert.deepEqual(normalizeEvidence([{ source: "bank-reconciliation", complete: true }]), [{ source: "bank-reconciliation", complete: true }]);
  assert.equal(normalizeEvidence([{ nested: { secret: "no" } }]), null);
  assert.equal(normalizeEvidence("not evidence"), null);
});