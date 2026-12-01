export function invitationRoleForSource(role: "admin" | "etm", intakeSubmissionId?: string): "admin" | "etm" {
  return intakeSubmissionId ? "etm" : role;
}