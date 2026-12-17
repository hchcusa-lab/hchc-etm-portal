import { and, desc, eq, gt, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { Router, type IRouter, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import {
  AssignAdminDepartmentMemberBody,
  AssignAdminDepartmentMemberParams,
  AssignAdminDepartmentMemberResponse,
  CreateAdminDepartmentWorkItemBody,
  CreateAdminDepartmentWorkItemParams,
  CreateAdminDepartmentWorkItemResponse,
  CreatePortalDepartmentApprovalRequestBody,
  CreatePortalDepartmentApprovalRequestParams,
  CreatePortalDepartmentApprovalRequestResponse,
  DecideAdminDepartmentApprovalBody,
  DecideAdminDepartmentApprovalParams,
  DecideAdminDepartmentApprovalResponse,
  GetAdminDepartmentAgentsResponse,
  GetPortalDepartmentsResponse,
  ProvisionAdminCfoDepartmentResponse,
  ReviewAdminDepartmentBlueprintBody,
  ReviewAdminDepartmentBlueprintParams,
  ReviewAdminDepartmentBlueprintResponse,
  UpdateAdminDepartmentAgentBody,
  UpdateAdminDepartmentAgentParams,
  UpdateAdminDepartmentAgentResponse,
  UpdateAdminDepartmentBlueprintBody,
  UpdateAdminDepartmentBlueprintParams,
  UpdateAdminDepartmentBlueprintResponse,
  UpdatePortalDepartmentWorkItemBody,
  UpdatePortalDepartmentWorkItemParams,
  UpdatePortalDepartmentWorkItemResponse,
} from "@workspace/api-zod";
import {
  auditEventsTable,
  blueprintPayloadSchema,
  db,
  departmentActionTypes,
  departmentAgentsTable,
  departmentApprovalsTable,
  departmentBlueprintVersionsTable,
  departmentMembershipsTable,
  departmentToolPoliciesTable,
  departmentWorkItemsTable,
  portalUsersTable,
  profilesTable,
  type DepartmentActionType,
} from "@workspace/db";
import { cfoBlueprintPayload, cfoBlueprintSourceFileName } from "../lib/cfoBlueprint";
import { canTransitionWorkItem, normalizeEvidence, requiresHumanApproval } from "../lib/departmentOperationsPolicy";
import { requireAdmin, requirePortalUser } from "./portal";

type AuthedRequest = Request & { portalUser?: typeof portalUsersTable.$inferSelect };
const router: IRouter = Router();
const mutations = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: AuthedRequest) => req.portalUser?.id ?? "authenticated",
});

const highImpactActions = new Set<DepartmentActionType>([
  "financial_transaction",
  "regulated_submission",
  "external_communication",
  "access_change",
  "deletion",
  "sensitive_record_access",
]);

const toolPolicyDefinitions: Record<DepartmentActionType, {
  label: string;
  description: string;
  minimumAutonomy: "observe" | "recommend" | "draft" | "execute_internal" | "execute_external_approval" | "restricted";
  requiresApproval: boolean;
}> = {
  general: { label: "General department work", description: "Internal planning, checklists, and operational coordination.", minimumAutonomy: "recommend", requiresApproval: false },
  internal_finance: { label: "Internal financial analysis", description: "Reconciliation, calculations, monitoring, and internal reporting.", minimumAutonomy: "draft", requiresApproval: false },
  external_communication: { label: "External communication", description: "Messages or reports sent outside the portal.", minimumAutonomy: "execute_external_approval", requiresApproval: true },
  financial_transaction: { label: "Financial transaction", description: "Any movement, payment, refund, transfer, or commitment of funds.", minimumAutonomy: "execute_external_approval", requiresApproval: true },
  access_change: { label: "Access or permission change", description: "Account, role, bank, system, or data-access changes.", minimumAutonomy: "execute_external_approval", requiresApproval: true },
  regulated_submission: { label: "Regulated submission", description: "Tax, legal, healthcare, grant, or government filing.", minimumAutonomy: "execute_external_approval", requiresApproval: true },
  deletion: { label: "Deletion", description: "Deletion of records, work products, or configured resources.", minimumAutonomy: "execute_external_approval", requiresApproval: true },
  sensitive_record_access: { label: "Sensitive record access", description: "Access to configured sensitive or protected records.", minimumAutonomy: "execute_external_approval", requiresApproval: true },
};

function departmentView(department: typeof departmentAgentsTable.$inferSelect) {
  return department;
}

function blueprintView(blueprint: typeof departmentBlueprintVersionsTable.$inferSelect) {
  return blueprint;
}

function workItemView(workItem: typeof departmentWorkItemsTable.$inferSelect) {
  return workItem;
}

function approvalView(approval: typeof departmentApprovalsTable.$inferSelect) {
  return approval;
}

function toolPolicyView(policy: typeof departmentToolPoliciesTable.$inferSelect) {
  return {
    id: policy.id,
    actionType: policy.actionType,
    label: policy.label,
    description: policy.description,
    minimumAutonomy: policy.minimumAutonomy,
    requiresApproval: policy.requiresApproval,
    enabled: policy.enabled,
  };
}

async function audit(
  actorUserId: string,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await db.insert(auditEventsTable).values({ actorUserId, action, entityType, entityId, metadata });
}

async function expireApprovals(departmentAgentId?: string): Promise<void> {
  const condition = departmentAgentId
    ? and(
        eq(departmentApprovalsTable.departmentAgentId, departmentAgentId),
        eq(departmentApprovalsTable.status, "pending"),
        lte(departmentApprovalsTable.expiresAt, new Date()),
      )
    : and(
        eq(departmentApprovalsTable.status, "pending"),
        lte(departmentApprovalsTable.expiresAt, new Date()),
      );
  await db.update(departmentApprovalsTable)
    .set({ status: "expired", lockedAt: new Date() })
    .where(condition);
}

async function loadAdminDepartmentAgent(departmentAgentId: string) {
  await expireApprovals(departmentAgentId);
  const [department] = await db.select().from(departmentAgentsTable)
    .where(eq(departmentAgentsTable.id, departmentAgentId))
    .limit(1);
  if (!department) return null;
  const [blueprints, memberRows, toolPolicies, workItems, approvals] = await Promise.all([
    db.select().from(departmentBlueprintVersionsTable)
      .where(eq(departmentBlueprintVersionsTable.departmentAgentId, department.id))
      .orderBy(desc(departmentBlueprintVersionsTable.version)),
    db.select({
      membership: departmentMembershipsTable,
      displayName: profilesTable.displayName,
      verifiedEmail: portalUsersTable.verifiedEmail,
    }).from(departmentMembershipsTable)
      .innerJoin(portalUsersTable, eq(portalUsersTable.id, departmentMembershipsTable.userId))
      .innerJoin(profilesTable, eq(profilesTable.userId, departmentMembershipsTable.userId))
      .where(eq(departmentMembershipsTable.departmentAgentId, department.id)),
    db.select().from(departmentToolPoliciesTable)
      .where(eq(departmentToolPoliciesTable.departmentAgentId, department.id)),
    db.select().from(departmentWorkItemsTable)
      .where(eq(departmentWorkItemsTable.departmentAgentId, department.id))
      .orderBy(desc(departmentWorkItemsTable.createdAt))
      .limit(250),
    db.select().from(departmentApprovalsTable)
      .where(eq(departmentApprovalsTable.departmentAgentId, department.id))
      .orderBy(desc(departmentApprovalsTable.createdAt))
      .limit(250),
  ]);
  return {
    department: departmentView(department),
    blueprints: blueprints.map(blueprintView),
    members: memberRows.map(({ membership, displayName, verifiedEmail }) => ({
      id: membership.id,
      departmentAgentId: membership.departmentAgentId,
      userId: membership.userId,
      membershipRole: membership.membershipRole,
      displayName,
      verifiedEmail,
      createdAt: membership.createdAt,
    })),
    toolPolicies: toolPolicies.map(toolPolicyView),
    workItems: workItems.map(workItemView),
    approvals: approvals.map(approvalView),
  };
}

async function getActiveMembership(departmentAgentId: string, userId: string) {
  const [row] = await db.select({
    membership: departmentMembershipsTable,
    department: departmentAgentsTable,
  }).from(departmentMembershipsTable)
    .innerJoin(departmentAgentsTable, eq(departmentAgentsTable.id, departmentMembershipsTable.departmentAgentId))
    .where(and(
      eq(departmentMembershipsTable.departmentAgentId, departmentAgentId),
      eq(departmentMembershipsTable.userId, userId),
      eq(departmentAgentsTable.status, "active"),
    ))
    .limit(1);
  return row ?? null;
}

router.get("/portal/departments", requirePortalUser, async (req: AuthedRequest, res: Response): Promise<void> => {
  const user = req.portalUser!;
  const memberships = await db.select({
    membership: departmentMembershipsTable,
    department: departmentAgentsTable,
  }).from(departmentMembershipsTable)
    .innerJoin(departmentAgentsTable, eq(departmentAgentsTable.id, departmentMembershipsTable.departmentAgentId))
    .where(and(
      eq(departmentMembershipsTable.userId, user.id),
      eq(departmentAgentsTable.status, "active"),
    ));
  if (memberships.length === 0) {
    res.json(GetPortalDepartmentsResponse.parse([]));
    return;
  }
  const departmentIds = memberships.map(({ department }) => department.id);
  await Promise.all(departmentIds.map((id) => expireApprovals(id)));
  const [workItems, approvals, blueprints] = await Promise.all([
    db.select().from(departmentWorkItemsTable)
      .where(and(
        inArray(departmentWorkItemsTable.departmentAgentId, departmentIds),
        or(
          eq(departmentWorkItemsTable.assignedToUserId, user.id),
          isNull(departmentWorkItemsTable.assignedToUserId),
        ),
      ))
      .orderBy(desc(departmentWorkItemsTable.createdAt)),
    db.select().from(departmentApprovalsTable)
      .where(and(
        inArray(departmentApprovalsTable.departmentAgentId, departmentIds),
        eq(departmentApprovalsTable.requestedByUserId, user.id),
      ))
      .orderBy(desc(departmentApprovalsTable.createdAt)),
    db.select().from(departmentBlueprintVersionsTable)
      .where(and(
        inArray(departmentBlueprintVersionsTable.departmentAgentId, departmentIds),
        eq(departmentBlueprintVersionsTable.status, "active"),
      )),
  ]);
  const response = memberships.map(({ membership, department }) => {
    const departmentWork = workItems.filter((item) => item.departmentAgentId === department.id);
    const departmentApprovals = approvals.filter((approval) => approval.departmentAgentId === department.id);
    return {
      department: departmentView(department),
      blueprint: blueprints.find((blueprint) => blueprint.id === department.activeBlueprintVersionId) ?? null,
      membershipRole: membership.membershipRole,
      workItems: departmentWork.map(workItemView),
      approvals: departmentApprovals.map(approvalView),
      metrics: {
        open: departmentWork.filter((item) => !["completed", "rejected"].includes(item.status)).length,
        blocked: departmentWork.filter((item) => item.status === "blocked").length,
        overdue: departmentWork.filter((item) => item.status === "overdue" || (item.dueAt && item.dueAt < new Date() && item.status !== "completed")).length,
        completed: departmentWork.filter((item) => item.status === "completed").length,
        pendingApproval: departmentApprovals.filter((approval) => approval.status === "pending").length,
      },
    };
  });
  res.json(GetPortalDepartmentsResponse.parse(response));
});

router.patch(
  "/portal/departments/:departmentId/work-items/:workItemId",
  requirePortalUser,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = UpdatePortalDepartmentWorkItemParams.safeParse(req.params);
    const body = UpdatePortalDepartmentWorkItemBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "Invalid work item update" });
      return;
    }
    const user = req.portalUser!;
    const membership = await getActiveMembership(params.data.departmentId, user.id);
    if (!membership) {
      res.status(404).json({ error: "Department workspace not found" });
      return;
    }
    const [workItem] = await db.select().from(departmentWorkItemsTable)
      .where(and(
        eq(departmentWorkItemsTable.id, params.data.workItemId),
        eq(departmentWorkItemsTable.departmentAgentId, params.data.departmentId),
        or(eq(departmentWorkItemsTable.assignedToUserId, user.id), isNull(departmentWorkItemsTable.assignedToUserId)),
      ))
      .limit(1);
    if (!workItem) {
      res.status(404).json({ error: "Work item not found" });
      return;
    }
    if (body.data.status === "needs_approval") {
      res.status(409).json({ error: "Use the approval request action for approval-dependent work" });
      return;
    }
    if (!canTransitionWorkItem(workItem.status, body.data.status)) {
      res.status(409).json({ error: "That work item transition is not allowed" });
      return;
    }
    const evidence = body.data.completionEvidence === undefined
      ? workItem.completionEvidence
      : normalizeEvidence(body.data.completionEvidence);
    if (!evidence) {
      res.status(400).json({ error: "Completion evidence is invalid" });
      return;
    }
    if (body.data.status === "completed" && evidence.length === 0) {
      res.status(409).json({ error: "Completion evidence is required" });
      return;
    }
    if (body.data.status === "blocked" && !body.data.blockedReason?.trim()) {
      res.status(409).json({ error: "A blocked reason is required" });
      return;
    }
    if (body.data.status === "completed") {
      await expireApprovals(params.data.departmentId);
      const [policy] = await db.select().from(departmentToolPoliciesTable)
        .where(and(
          eq(departmentToolPoliciesTable.departmentAgentId, params.data.departmentId),
          eq(departmentToolPoliciesTable.actionType, workItem.actionType),
        ))
        .limit(1);
      const decision = requiresHumanApproval({
        autonomyLevel: membership.department.autonomyLevel,
        actionType: workItem.actionType,
        policyRequiresApproval: policy?.requiresApproval,
      });
      if (!decision.allowed) {
        res.status(403).json({ error: decision.reason });
        return;
      }
      if (decision.requiresApproval) {
        const [approval] = await db.select({ id: departmentApprovalsTable.id }).from(departmentApprovalsTable)
          .where(and(
            eq(departmentApprovalsTable.workItemId, workItem.id),
            eq(departmentApprovalsTable.status, "approved"),
          ))
          .limit(1);
        if (!approval) {
          res.status(409).json({ error: "Approved human authorization is required before completion" });
          return;
        }
      }
    }
    const [updated] = await db.update(departmentWorkItemsTable).set({
      status: body.data.status,
      completionEvidence: evidence,
      blockedReason: body.data.status === "blocked" ? body.data.blockedReason!.trim() : null,
      completedAt: body.data.status === "completed" ? new Date() : null,
      updatedAt: new Date(),
    }).where(and(
      eq(departmentWorkItemsTable.id, workItem.id),
      eq(departmentWorkItemsTable.status, workItem.status),
    )).returning();
    if (!updated) {
      res.status(409).json({ error: "The work item changed; refresh and try again" });
      return;
    }
    await audit(user.id, "department_work_item_updated", "department_work_item", updated.id, {
      departmentAgentId: updated.departmentAgentId,
      previousStatus: workItem.status,
      status: updated.status,
      evidenceCount: updated.completionEvidence.length,
    });
    res.json(UpdatePortalDepartmentWorkItemResponse.parse(workItemView(updated)));
  },
);

router.post(
  "/portal/departments/:departmentId/work-items/:workItemId/approval-requests",
  requirePortalUser,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = CreatePortalDepartmentApprovalRequestParams.safeParse(req.params);
    const body = CreatePortalDepartmentApprovalRequestBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "Invalid approval request" });
      return;
    }
    const user = req.portalUser!;
    const membership = await getActiveMembership(params.data.departmentId, user.id);
    if (!membership) {
      res.status(404).json({ error: "Department workspace not found" });
      return;
    }
    await expireApprovals(params.data.departmentId);
    const [workItem] = await db.select().from(departmentWorkItemsTable)
      .where(and(
        eq(departmentWorkItemsTable.id, params.data.workItemId),
        eq(departmentWorkItemsTable.departmentAgentId, params.data.departmentId),
        or(eq(departmentWorkItemsTable.assignedToUserId, user.id), isNull(departmentWorkItemsTable.assignedToUserId)),
      ))
      .limit(1);
    if (!workItem || ["completed", "rejected"].includes(workItem.status)) {
      res.status(404).json({ error: "Actionable work item not found" });
      return;
    }
    const [policy] = await db.select().from(departmentToolPoliciesTable)
      .where(and(
        eq(departmentToolPoliciesTable.departmentAgentId, params.data.departmentId),
        eq(departmentToolPoliciesTable.actionType, workItem.actionType),
      ))
      .limit(1);
    if (!policy?.enabled) {
      res.status(403).json({ error: "This action is disabled for the department" });
      return;
    }
    const decision = requiresHumanApproval({
      autonomyLevel: membership.department.autonomyLevel,
      actionType: workItem.actionType,
      policyRequiresApproval: policy.requiresApproval,
    });
    if (!decision.allowed) {
      res.status(403).json({ error: decision.reason });
      return;
    }
    if (!decision.requiresApproval) {
      res.status(409).json({ error: "This work item does not require an approval request" });
      return;
    }
    const [existing] = await db.select({ id: departmentApprovalsTable.id }).from(departmentApprovalsTable)
      .where(and(
        eq(departmentApprovalsTable.workItemId, workItem.id),
        eq(departmentApprovalsTable.status, "pending"),
      ))
      .limit(1);
    if (existing) {
      res.status(409).json({ error: "An approval request is already pending" });
      return;
    }
    const approval = await db.transaction(async (tx) => {
      const [created] = await tx.insert(departmentApprovalsTable).values({
        departmentAgentId: params.data.departmentId,
        workItemId: workItem.id,
        requestedByUserId: user.id,
        actionType: workItem.actionType,
        requestSummary: body.data.requestSummary.trim(),
        expiresAt: new Date(Date.now() + body.data.expiresInHours * 60 * 60 * 1000),
      }).returning();
      await tx.update(departmentWorkItemsTable).set({ status: "needs_approval", updatedAt: new Date() })
        .where(and(eq(departmentWorkItemsTable.id, workItem.id), ne(departmentWorkItemsTable.status, "completed")));
      return created;
    });
    if (!approval) throw new Error("Approval request could not be created");
    await audit(user.id, "department_approval_requested", "department_approval", approval.id, {
      departmentAgentId: approval.departmentAgentId,
      workItemId: approval.workItemId,
      actionType: approval.actionType,
      expiresAt: approval.expiresAt.toISOString(),
    });
    res.status(201).json(CreatePortalDepartmentApprovalRequestResponse.parse(approvalView(approval)));
  },
);

router.get("/admin/department-agents", requirePortalUser, requireAdmin, async (_req, res: Response): Promise<void> => {
  const departments = await db.select({ id: departmentAgentsTable.id }).from(departmentAgentsTable)
    .orderBy(desc(departmentAgentsTable.createdAt));
  const rows = (await Promise.all(departments.map(({ id }) => loadAdminDepartmentAgent(id))))
    .filter((row): row is NonNullable<typeof row> => Boolean(row));
  res.json(GetAdminDepartmentAgentsResponse.parse(rows));
});

router.post(
  "/admin/department-agents/provision-cfo",
  requirePortalUser,
  requireAdmin,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const [existing] = await db.select({ id: departmentAgentsTable.id }).from(departmentAgentsTable)
      .where(eq(departmentAgentsTable.slug, "finance-cfo"))
      .limit(1);
    if (existing) {
      const view = await loadAdminDepartmentAgent(existing.id);
      if (!view) throw new Error("CFO department could not be loaded");
      res.json(ProvisionAdminCfoDepartmentResponse.parse(view));
      return;
    }
    const user = req.portalUser!;
    const departmentId = await db.transaction(async (tx) => {
      const [department] = await tx.insert(departmentAgentsTable).values({
        slug: "finance-cfo",
        name: "Chief Financial Officer Agent",
        description: "Governed finance operations workspace derived from the approved HCHC Financial Department Blueprint.",
        status: "draft",
        autonomyLevel: "recommend",
      }).returning();
      if (!department) throw new Error("CFO department could not be created");
      const [blueprint] = await tx.insert(departmentBlueprintVersionsTable).values({
        departmentAgentId: department.id,
        version: 1,
        title: "HCHC Financial Department Operating Blueprint",
        sourceFileName: cfoBlueprintSourceFileName,
        status: "draft",
        payload: cfoBlueprintPayload,
        assumptions: [
          "Licensed accountants, tax professionals, legal counsel, and authorized executives retain final authority.",
          "No accounting, banking, payroll, healthcare, grant, tax, or payment provider is connected by this blueprint.",
          "All configured thresholds and external actions require separate administrator review.",
        ],
        unresolvedQuestions: [
          "Confirm legal entity and subsidiary structure.",
          "Define payment, procurement, and capital approval thresholds.",
          "Select systems of record and approved providers.",
          "Approve data-retention periods and escalation recipients.",
        ],
        risks: cfoBlueprintPayload.risks,
        createdByUserId: user.id,
      }).returning();
      if (!blueprint) throw new Error("CFO blueprint could not be created");
      await tx.insert(departmentToolPoliciesTable).values(
        departmentActionTypes.map((actionType) => ({
          departmentAgentId: department.id,
          actionType,
          ...toolPolicyDefinitions[actionType],
        })),
      );
      await tx.insert(departmentWorkItemsTable).values(
        cfoBlueprintPayload.roadmap.map((roadmap, index) => ({
          departmentAgentId: department.id,
          blueprintVersionId: blueprint.id,
          createdByUserId: user.id,
          title: roadmap.period,
          description: roadmap.outcomes.join(" • "),
          sourceSection: "12_month_roadmap",
          status: "queued" as const,
          actionType: "internal_finance" as const,
          priority: index === 0 ? "high" as const : "normal" as const,
        })),
      );
      await tx.insert(auditEventsTable).values({
        actorUserId: user.id,
        action: "cfo_department_provisioned",
        entityType: "department_agent",
        entityId: department.id,
        metadata: { blueprintVersion: 1, sourceType: "administrator_supplied_blueprint", externalConnections: false },
      });
      return department.id;
    });
    const view = await loadAdminDepartmentAgent(departmentId);
    if (!view) throw new Error("CFO department could not be loaded");
    res.status(201).json(ProvisionAdminCfoDepartmentResponse.parse(view));
  },
);

router.patch(
  "/admin/department-agents/:departmentId",
  requirePortalUser,
  requireAdmin,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = UpdateAdminDepartmentAgentParams.safeParse(req.params);
    const body = UpdateAdminDepartmentAgentBody.safeParse(req.body);
    if (!params.success || !body.success || Object.keys(body.data).length === 0) {
      res.status(400).json({ error: "Invalid department agent update" });
      return;
    }
    const [current] = await db.select().from(departmentAgentsTable)
      .where(eq(departmentAgentsTable.id, params.data.departmentId))
      .limit(1);
    if (!current) {
      res.status(404).json({ error: "Department agent not found" });
      return;
    }
    if (body.data.status === "active" && !current.activeBlueprintVersionId) {
      res.status(409).json({ error: "Approve and activate a blueprint before activating the department" });
      return;
    }
    if (current.status === "archived" && body.data.status && body.data.status !== "archived") {
      res.status(409).json({ error: "Archived department agents cannot be reactivated" });
      return;
    }
    const [updated] = await db.update(departmentAgentsTable)
      .set({ ...body.data, updatedAt: new Date() })
      .where(eq(departmentAgentsTable.id, current.id))
      .returning();
    await audit(req.portalUser!.id, "department_agent_updated", "department_agent", current.id, {
      previousStatus: current.status,
      status: updated!.status,
      previousAutonomy: current.autonomyLevel,
      autonomyLevel: updated!.autonomyLevel,
    });
    res.json(UpdateAdminDepartmentAgentResponse.parse(departmentView(updated!)));
  },
);

router.post(
  "/admin/department-agents/:departmentId/members",
  requirePortalUser,
  requireAdmin,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = AssignAdminDepartmentMemberParams.safeParse(req.params);
    const body = AssignAdminDepartmentMemberBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "Invalid department assignment" });
      return;
    }
    const [[department], [member]] = await Promise.all([
      db.select({ id: departmentAgentsTable.id }).from(departmentAgentsTable)
        .where(eq(departmentAgentsTable.id, params.data.departmentId)).limit(1),
      db.select({ user: portalUsersTable, profile: profilesTable }).from(portalUsersTable)
        .innerJoin(profilesTable, eq(profilesTable.userId, portalUsersTable.id))
        .where(and(
          eq(portalUsersTable.id, body.data.userId),
          eq(portalUsersTable.role, "etm"),
          eq(portalUsersTable.status, "active"),
        )).limit(1),
    ]);
    if (!department || !member) {
      res.status(404).json({ error: "Active ETM or department agent not found" });
      return;
    }
    const [membership] = await db.insert(departmentMembershipsTable).values({
      departmentAgentId: department.id,
      userId: member.user.id,
      membershipRole: body.data.membershipRole,
      assignedByUserId: req.portalUser!.id,
    }).onConflictDoUpdate({
      target: [departmentMembershipsTable.departmentAgentId, departmentMembershipsTable.userId],
      set: { membershipRole: body.data.membershipRole, assignedByUserId: req.portalUser!.id },
    }).returning();
    await audit(req.portalUser!.id, "department_member_assigned", "department_membership", membership!.id, {
      departmentAgentId: department.id,
      userId: member.user.id,
      membershipRole: membership!.membershipRole,
    });
    res.status(201).json(AssignAdminDepartmentMemberResponse.parse({
      id: membership!.id,
      departmentAgentId: department.id,
      userId: member.user.id,
      membershipRole: membership!.membershipRole,
      displayName: member.profile.displayName,
      verifiedEmail: member.user.verifiedEmail,
      createdAt: membership!.createdAt,
    }));
  },
);

router.patch(
  "/admin/department-agents/:departmentId/blueprints/:blueprintId",
  requirePortalUser,
  requireAdmin,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = UpdateAdminDepartmentBlueprintParams.safeParse(req.params);
    const body = UpdateAdminDepartmentBlueprintBody.safeParse(req.body);
    if (!params.success || !body.success || Object.keys(body.data).length === 0) {
      res.status(400).json({ error: "Invalid blueprint update" });
      return;
    }
    const payload = body.data.payload ? blueprintPayloadSchema.safeParse(body.data.payload) : null;
    if (payload && !payload.success) {
      res.status(400).json({ error: "The operating blueprint is invalid" });
      return;
    }
    const [updated] = await db.update(departmentBlueprintVersionsTable).set({
      ...body.data,
      ...(payload?.success ? { payload: payload.data } : {}),
      updatedAt: new Date(),
    }).where(and(
      eq(departmentBlueprintVersionsTable.id, params.data.blueprintId),
      eq(departmentBlueprintVersionsTable.departmentAgentId, params.data.departmentId),
      eq(departmentBlueprintVersionsTable.status, "draft"),
    )).returning();
    if (!updated) {
      res.status(409).json({ error: "Only draft blueprints can be edited" });
      return;
    }
    await audit(req.portalUser!.id, "department_blueprint_updated", "department_blueprint", updated.id, {
      departmentAgentId: updated.departmentAgentId,
      version: updated.version,
      fields: Object.keys(body.data),
    });
    res.json(UpdateAdminDepartmentBlueprintResponse.parse(blueprintView(updated)));
  },
);

router.post(
  "/admin/department-agents/:departmentId/blueprints/:blueprintId/review",
  requirePortalUser,
  requireAdmin,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = ReviewAdminDepartmentBlueprintParams.safeParse(req.params);
    const body = ReviewAdminDepartmentBlueprintBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "Invalid blueprint review action" });
      return;
    }
    const user = req.portalUser!;
    let reviewed: typeof departmentBlueprintVersionsTable.$inferSelect | undefined;
    if (body.data.action === "approve") {
      [reviewed] = await db.update(departmentBlueprintVersionsTable).set({
        status: "approved",
        approvedByUserId: user.id,
        approvedAt: new Date(),
        updatedAt: new Date(),
      }).where(and(
        eq(departmentBlueprintVersionsTable.id, params.data.blueprintId),
        eq(departmentBlueprintVersionsTable.departmentAgentId, params.data.departmentId),
        eq(departmentBlueprintVersionsTable.status, "draft"),
      )).returning();
    } else if (body.data.action === "activate") {
      reviewed = await db.transaction(async (tx) => {
        const [activated] = await tx.update(departmentBlueprintVersionsTable).set({
          status: "active",
          activatedAt: new Date(),
          updatedAt: new Date(),
        }).where(and(
          eq(departmentBlueprintVersionsTable.id, params.data.blueprintId),
          eq(departmentBlueprintVersionsTable.departmentAgentId, params.data.departmentId),
          eq(departmentBlueprintVersionsTable.status, "approved"),
        )).returning();
        if (!activated) return undefined;
        await tx.update(departmentBlueprintVersionsTable).set({ status: "archived", updatedAt: new Date() })
          .where(and(
            eq(departmentBlueprintVersionsTable.departmentAgentId, params.data.departmentId),
            eq(departmentBlueprintVersionsTable.status, "active"),
            ne(departmentBlueprintVersionsTable.id, activated.id),
          ));
        await tx.update(departmentAgentsTable).set({
          activeBlueprintVersionId: activated.id,
          status: "active",
          updatedAt: new Date(),
        }).where(eq(departmentAgentsTable.id, params.data.departmentId));
        return activated;
      });
    } else {
      reviewed = await db.transaction(async (tx) => {
        const [archived] = await tx.update(departmentBlueprintVersionsTable).set({
          status: "archived",
          updatedAt: new Date(),
        }).where(and(
          eq(departmentBlueprintVersionsTable.id, params.data.blueprintId),
          eq(departmentBlueprintVersionsTable.departmentAgentId, params.data.departmentId),
          ne(departmentBlueprintVersionsTable.status, "archived"),
        )).returning();
        if (archived) {
          await tx.update(departmentAgentsTable).set({
            activeBlueprintVersionId: null,
            status: "paused",
            updatedAt: new Date(),
          }).where(and(
            eq(departmentAgentsTable.id, params.data.departmentId),
            eq(departmentAgentsTable.activeBlueprintVersionId, archived.id),
          ));
        }
        return archived;
      });
    }
    if (!reviewed) {
      res.status(409).json({ error: "The blueprint state changed or the requested transition is not allowed" });
      return;
    }
    await audit(user.id, `department_blueprint_${body.data.action}d`, "department_blueprint", reviewed.id, {
      departmentAgentId: reviewed.departmentAgentId,
      version: reviewed.version,
      status: reviewed.status,
    });
    res.json(ReviewAdminDepartmentBlueprintResponse.parse(blueprintView(reviewed)));
  },
);

router.post(
  "/admin/department-agents/:departmentId/work-items",
  requirePortalUser,
  requireAdmin,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = CreateAdminDepartmentWorkItemParams.safeParse(req.params);
    const body = CreateAdminDepartmentWorkItemBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "Invalid department work item" });
      return;
    }
    const [department] = await db.select().from(departmentAgentsTable)
      .where(eq(departmentAgentsTable.id, params.data.departmentId)).limit(1);
    if (!department || department.status === "archived") {
      res.status(404).json({ error: "Department agent not found" });
      return;
    }
    const [policy] = await db.select().from(departmentToolPoliciesTable)
      .where(and(
        eq(departmentToolPoliciesTable.departmentAgentId, department.id),
        eq(departmentToolPoliciesTable.actionType, body.data.actionType),
      )).limit(1);
    if (!policy?.enabled) {
      res.status(403).json({ error: "This action is disabled for the department" });
      return;
    }
    const permission = requiresHumanApproval({
      autonomyLevel: department.autonomyLevel,
      actionType: body.data.actionType,
      policyRequiresApproval: policy.requiresApproval,
    });
    if (!permission.allowed) {
      res.status(403).json({ error: permission.reason });
      return;
    }
    if (body.data.assignedToUserId) {
      const [membership] = await db.select({ id: departmentMembershipsTable.id }).from(departmentMembershipsTable)
        .where(and(
          eq(departmentMembershipsTable.departmentAgentId, department.id),
          eq(departmentMembershipsTable.userId, body.data.assignedToUserId),
        )).limit(1);
      if (!membership) {
        res.status(409).json({ error: "Assign the ETM to this department before assigning work" });
        return;
      }
    }
    const user = req.portalUser!;
    const created = await db.transaction(async (tx) => {
      const [workItem] = await tx.insert(departmentWorkItemsTable).values({
        departmentAgentId: department.id,
        blueprintVersionId: department.activeBlueprintVersionId,
        assignedToUserId: body.data.assignedToUserId ?? null,
        createdByUserId: user.id,
        title: body.data.title.trim(),
        description: body.data.description.trim(),
        sourceSection: body.data.sourceSection?.trim() || null,
        status: permission.requiresApproval ? "needs_approval" : "queued",
        actionType: body.data.actionType,
        priority: body.data.priority,
        dueAt: body.data.dueAt ?? null,
      }).returning();
      if (!workItem) throw new Error("Department work item could not be created");
      if (permission.requiresApproval) {
        await tx.insert(departmentApprovalsTable).values({
          departmentAgentId: department.id,
          workItemId: workItem.id,
          requestedByUserId: user.id,
          actionType: workItem.actionType,
          requestSummary: `${workItem.title}: ${permission.reason}`,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });
      }
      return workItem;
    });
    await audit(user.id, "department_work_item_created", "department_work_item", created.id, {
      departmentAgentId: created.departmentAgentId,
      actionType: created.actionType,
      requiresApproval: permission.requiresApproval,
      assigned: Boolean(created.assignedToUserId),
    });
    res.status(201).json(CreateAdminDepartmentWorkItemResponse.parse(workItemView(created)));
  },
);

router.patch(
  "/admin/department-approvals/:approvalId",
  requirePortalUser,
  requireAdmin,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = DecideAdminDepartmentApprovalParams.safeParse(req.params);
    const body = DecideAdminDepartmentApprovalBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "Invalid approval decision" });
      return;
    }
    const user = req.portalUser!;
    const [current] = await db.select().from(departmentApprovalsTable)
      .where(eq(departmentApprovalsTable.id, params.data.approvalId))
      .limit(1);
    if (!current) {
      res.status(404).json({ error: "Approval request not found" });
      return;
    }
    await expireApprovals(current.departmentAgentId);
    if (current.status !== "pending" || current.expiresAt <= new Date()) {
      res.status(409).json({ error: "This approval request is expired or locked" });
      return;
    }
    if (current.requestedByUserId === user.id && highImpactActions.has(current.actionType)) {
      res.status(409).json({ error: "A different administrator must approve this high-impact action" });
      return;
    }
    const status = body.data.decision === "approve" ? "approved" : "rejected";
    const approval = await db.transaction(async (tx) => {
      const [decided] = await tx.update(departmentApprovalsTable).set({
        status,
        approvedByUserId: user.id,
        decisionNote: body.data.note?.trim() || null,
        decidedAt: new Date(),
        lockedAt: new Date(),
      }).where(and(
        eq(departmentApprovalsTable.id, current.id),
        eq(departmentApprovalsTable.status, "pending"),
        gt(departmentApprovalsTable.expiresAt, new Date()),
      )).returning();
      if (!decided) return undefined;
      await tx.update(departmentWorkItemsTable).set({
        status: status === "approved" ? "in_progress" : "rejected",
        updatedAt: new Date(),
      }).where(and(
        eq(departmentWorkItemsTable.id, decided.workItemId),
        eq(departmentWorkItemsTable.status, "needs_approval"),
      ));
      return decided;
    });
    if (!approval) {
      res.status(409).json({ error: "The approval request changed or expired; refresh and try again" });
      return;
    }
    await audit(user.id, `department_approval_${status}`, "department_approval", approval.id, {
      departmentAgentId: approval.departmentAgentId,
      workItemId: approval.workItemId,
      actionType: approval.actionType,
      noteProvided: Boolean(body.data.note?.trim()),
    });
    res.json(DecideAdminDepartmentApprovalResponse.parse(approvalView(approval)));
  },
);

export default router;