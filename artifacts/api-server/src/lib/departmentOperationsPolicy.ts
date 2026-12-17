import type { DepartmentActionType, DepartmentAutonomyLevel } from "@workspace/db";

const supportedAutonomyLevels: DepartmentAutonomyLevel[] = [
  "observe", "recommend", "draft", "execute_internal", "execute_external_approval", "restricted",
];
const supportedActionTypes: DepartmentActionType[] = [
  "general", "internal_finance", "external_communication", "financial_transaction",
  "access_change", "regulated_submission", "deletion", "sensitive_record_access",
];

const autonomyRank: Record<DepartmentAutonomyLevel, number> = {
  restricted: -1,
  observe: 0,
  recommend: 1,
  draft: 2,
  execute_internal: 3,
  execute_external_approval: 4,
};

const alwaysApprovalActions = new Set<DepartmentActionType>([
  "financial_transaction",
  "regulated_submission",
  "external_communication",
  "access_change",
  "deletion",
  "sensitive_record_access",
]);

export function requiresHumanApproval(input: {
  autonomyLevel: DepartmentAutonomyLevel;
  actionType: DepartmentActionType;
  policyRequiresApproval?: boolean;
}): { allowed: boolean; requiresApproval: boolean; reason: string } {
  if (!supportedAutonomyLevels.includes(input.autonomyLevel) || !supportedActionTypes.includes(input.actionType)) {
    return { allowed: false, requiresApproval: false, reason: "Unsupported autonomy or action policy." };
  }
  if (input.autonomyLevel === "restricted") {
    return { allowed: false, requiresApproval: false, reason: "This department agent is restricted from taking actions." };
  }
  if (autonomyRank[input.autonomyLevel] < autonomyRank.draft) {
    return { allowed: true, requiresApproval: false, reason: "The agent may observe or recommend work but may not execute it." };
  }
  const requiresApproval = Boolean(input.policyRequiresApproval) || alwaysApprovalActions.has(input.actionType) || input.autonomyLevel === "execute_external_approval";
  return {
    allowed: true,
    requiresApproval,
    reason: requiresApproval ? "Human approval is required before this consequential action." : "This is an internal action within the configured autonomy boundary.",
  };
}

const workTransitions: Record<string, Set<string>> = {
  queued: new Set(["in_progress", "blocked", "needs_approval", "overdue"]),
  in_progress: new Set(["queued", "blocked", "completed", "needs_approval", "overdue"]),
  blocked: new Set(["queued", "in_progress", "needs_approval", "overdue"]),
  overdue: new Set(["queued", "in_progress", "blocked", "completed", "needs_approval"]),
  needs_approval: new Set(["in_progress", "completed", "rejected"]),
  completed: new Set(),
  rejected: new Set(["queued"]),
};

export function canTransitionWorkItem(from: string, to: string): boolean {
  return workTransitions[from]?.has(to) ?? false;
}

export function approvalStateAt(status: string, expiresAt: Date, now = new Date()): "pending" | "approved" | "rejected" | "expired" | "locked" {
  if (status === "pending" && expiresAt.getTime() <= now.getTime()) return "expired";
  if (status === "expired") return "locked";
  return status as "pending" | "approved" | "rejected" | "expired" | "locked";
}

export function normalizeEvidence(value: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(value) || value.length > 20) return null;
  const result: Record<string, unknown>[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const record = item as Record<string, unknown>;
    if (Object.keys(record).length > 12) return null;
    const safe: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(record)) {
      if (!/^[A-Za-z][A-Za-z0-9_ -]{0,60}$/.test(key)) return null;
      if (typeof entry !== "string" && typeof entry !== "number" && typeof entry !== "boolean" && entry !== null) return null;
      if (typeof entry === "string" && entry.length > 1000) return null;
      safe[key] = entry;
    }
    result.push(safe);
  }
  return result;
}