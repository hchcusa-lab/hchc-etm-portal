import { createHash, randomUUID, timingSafeEqual } from "crypto";
import { clerkClient, getAuth } from "@clerk/express";
import { and, count, desc, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import rateLimit from "express-rate-limit";
import {
  CreateAdminAvatarAssignmentBody, CreateAdminAvatarAssignmentResponse, CreateAdminIntakeBody, CreateAdminIntakeResponse,
  CreateAdminInvitationBody, CreateAdminInvitationResponse, CreatePortalDocumentBody, CreatePortalDocumentResponse,
  GetAdminDocumentsResponse, GetAdminOverviewResponse, GetPortalMeResponse, PreviewInvitationBody, PreviewInvitationResponse,
  ReceiveGoogleIntakeBody, ReceiveGoogleIntakeResponse, RedeemInvitationBody, RedeemInvitationResponse,
  ReviewAdminDocumentBody, ReviewAdminDocumentParams, ReviewAdminDocumentResponse,
  UpdateAdminIntakeBody, UpdateAdminIntakeParams, UpdateAdminIntakeResponse, UpdatePortalAssignmentBody,
  UpdatePortalAssignmentParams, UpdatePortalAssignmentResponse, UpdatePortalProfileBody, UpdatePortalProfileResponse,
  UpdateAdminIntegrationBody, UpdateAdminIntegrationParams, UpdateAdminIntegrationResponse, ReceiveResendWebhookResponse,
  GetAdminPoliciesResponse, GetAdminPolicySignaturesParams, GetAdminPolicySignaturesResponse,
  GetPortalPoliciesResponse, GetPortalPolicyEvidenceParams, GetPortalPolicyEvidenceResponse,
  DownloadAdminPolicySignatureEvidenceParams, DownloadPortalPolicyEvidenceParams,
  PublishAdminPolicyBody, PublishAdminPolicyResponse, SignPortalPolicyBody, SignPortalPolicyParams, SignPortalPolicyResponse,
  GetPortalUpdatesResponse, MarkPortalAppUpdateReadParams, MarkPortalAppUpdateReadResponse,
  GetAdminAppUpdatesQueryParams, GetAdminAppUpdatesResponse, PublishAdminAppUpdateBody, PublishAdminAppUpdateResponse,
  UnsubscribeFromUpdateEmailsBody, UnsubscribeFromUpdateEmailsResponse,
  GetPortalProviderSummaryParams, GetPortalProviderSummaryResponse,
} from "@workspace/api-zod";
import { appUpdatesTable, assignmentsTable, auditEventsTable, avatarAgentsTable, avatarAssetsTable, avatarAssignmentsTable, complianceRecordsTable, db, disciplinesTable, documentUploadGrantsTable, documentsTable, intakeSubmissionsTable, integrationAdaptersTable, invitationDeliveriesTable, invitationDeliveryEventsTable, invitationsTable, policySignaturesTable, portalUsersTable, profilesTable, seedDevelopmentPortalWorkspace, signablePoliciesTable, signablePolicyVersionsTable, titlesTable, updateEmailBatchesTable, updateEmailDeliveriesTable, updateReadsTable, userDisciplinesTable, userTitlesTable } from "@workspace/db";
import { ObjectStorageService } from "../lib/objectStorage";
import { servePrivateMedia } from "../lib/privateMedia";
import { validateDocumentMetadata } from "../lib/documentSecurity";
import {
  canonicalGoogleIntakeSubmissionId,
  intakeFormTypes,
  normalizeGoogleIntakePayload,
  redactIntakeData,
  shouldAutoInviteGoogleIntake,
} from "../lib/intakeAdapters";
import { canRoleAccessProvider, integrationProviders, isIntegrationProvider, normalizeProviderLaunchUrl, type IntegrationProvider } from "../lib/integrationPolicy";
import { buildCnaBuddySsoRedirect, cnaBuddyRoleForPortalRole, mintCnaBuddySsoAssertion } from "../lib/cnaBuddySso";
import { canReuseIntakeInvitation } from "../lib/invitationLifecycle";
import { createAndDeliverInvitation } from "../lib/portalInvitation";
import { canBootstrapPortalAdmin, isConfiguredAdminEmail } from "../lib/portalBootstrap";
import { EmailDeliveryError, verifyAndParseResendWebhook } from "../lib/emailDelivery";
import { maxUpdateEmailRecipients, readUpdateEmailUnsubscribeToken } from "../lib/appUpdateEmails";
import { ProviderReadError, readProviderSummary } from "../lib/providerSummaries";
import { readHealthState, visibleHealthStatus } from "../lib/integrationHealthPolicy";
import { getLegalPolicyStatus, needsLegalPolicyReview, persistLegalPolicyRelease, recordLegalPolicyAcceptance, StalePolicyReleaseError } from "../lib/legalPolicies";
import { currentLegalPolicies, matchesCurrentPolicyRelease } from "../lib/legalPolicyCatalog";
import { legalPolicyVersionsTable } from "@workspace/db";
import { courseCohortsTable } from "@workspace/db";
import { GetPolicyAssignmentOptionsResponse, GetAdminPolicyAssignmentParams, GetAdminPolicyAssignmentResponse, SetAdminPolicyAssignmentParams, SetAdminPolicyAssignmentBody, SetAdminPolicyAssignmentResponse } from "@workspace/api-zod";
import { allMembers, assignedPolicy, readPolicyAssignment, replacePolicyAssignment, validatePolicyAssignment, writePolicyAssignment } from "../lib/policyAssignments";
import {
  AcceptLegalPoliciesBody, AcceptLegalPoliciesResponse, GetLegalPoliciesResponse,
  GetLegalPolicyVersionParams, GetLegalPolicyVersionResponse, GetMemberLegalPolicyStatusParams,
  GetMemberLegalPolicyStatusResponse, GetMyLegalPolicyStatusResponse,
} from "@workspace/api-zod";

type AuthedRequest = Request & { portalUser?: typeof portalUsersTable.$inferSelect };
const router: IRouter = Router();
const objects = new ObjectStorageService();
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function avatarAssetView(asset: typeof avatarAssetsTable.$inferSelect) {
  return {
    id: asset.id,
    fileName: asset.fileName,
    mediaType: asset.mediaType,
    sizeBytes: Number(asset.sizeBytes ?? 0),
    available: Boolean(asset.objectPath),
    assetKey: asset.assetKey,
    version: asset.version,
    status: asset.status,
    metadata: asset.metadata,
  };
}

function integrationView(integration: typeof integrationAdaptersTable.$inferSelect, includeLaunchUrl = true) {
  const provider = integration.provider as IntegrationProvider;
  const defaults = integrationProviders[provider];
  const metadata = integration.metadata ?? {};
  const health = readHealthState(metadata);
  let validatedLaunchUrl: string | null = null;
  if (defaults?.workspace && typeof metadata.launchUrl === "string") {
    try {
      validatedLaunchUrl = normalizeProviderLaunchUrl(provider, metadata.launchUrl);
    } catch {
      validatedLaunchUrl = null;
    }
  }
  const launchUrl = includeLaunchUrl ? validatedLaunchUrl : null;
  const status = defaults?.workspace && integration.status === "configurable" && !validatedLaunchUrl
    ? "disconnected"
    : integration.status;
  return {
    provider: integration.provider,
    status,
    label: defaults?.label ?? integration.provider,
    launchUrl,
    description: defaults?.description ?? "Connected provider.",
    updatedAt: integration.updatedAt,
    healthStatus: visibleHealthStatus({ ...health, status }),
    healthCheckedAt: health.healthCheckedAt,
    healthLastSuccessAt: health.healthLastSuccessAt,
  };
}

function isSensitiveConfigurationField(field: string): boolean {
  return /(secret|token|password|credential|private.?key|api.?key)/i.test(field);
}

async function audit(actorUserId: string | null, action: string, entityType: string, entityId: string, metadata: Record<string, unknown> = {}): Promise<void> {
  await db.insert(auditEventsTable).values({ actorUserId, action, entityType, entityId, metadata });
}

function safeSecretMatches(received: string | undefined, expected: string): boolean {
  if (!received) return false;
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  return receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer);
}

function intakeView(
  intake: typeof intakeSubmissionsTable.$inferSelect,
  invite?: typeof invitationsTable.$inferSelect,
  delivery?: typeof invitationDeliveriesTable.$inferSelect,
) {
  return {
    id: intake.id,
    status: intake.status,
    applicantEmail: intake.applicantEmail,
    formType: intake.formType,
    reviewData: redactIntakeData(intake.data),
    createdAt: intake.createdAt,
    invitation: invite && delivery ? {
      status: delivery.status,
      provider: delivery.provider,
      expiresAt: invite.expiresAt,
      sentAt: delivery.sentAt,
      failureCode: delivery.failureCode,
      failureMessage: delivery.failureMessage,
    } : null,
  };
}

function documentView(
  document: typeof documentsTable.$inferSelect,
  canDownload: boolean,
) {
  return {
    id: document.id,
    fileName: document.fileName,
    contentType: document.contentType,
    sizeBytes: Number(document.sizeBytes),
    status: document.status,
    validationCode: document.validationCode,
    reviewNote: document.reviewNote,
    reviewedAt: document.reviewedAt,
    downloadUrl: canDownload ? `/api/storage/documents/${document.id}` : null,
    createdAt: document.createdAt,
  };
}

async function verifiedEmail(userId: string): Promise<string> {
  const user = await clerkClient.users.getUser(userId);
  const email = user.emailAddresses.find((item) => item.id === user.primaryEmailAddressId);
  if (!email || email.verification?.status !== "verified") throw new Error("A verified Clerk email address is required");
  return email.emailAddress.trim().toLowerCase();
}
async function continueWithPolicyGate(req: AuthedRequest, res: Response, next: NextFunction, user: typeof portalUsersTable.$inferSelect): Promise<void> {
  req.portalUser = user;
  const policyExempt = req.path === "/portal/legal-policies" && ["GET", "POST"].includes(req.method);
  if (!policyExempt && await needsLegalPolicyReview(user)) {
    res.status(403).json({ error: "Review and accept the current portal policies before continuing", code: "POLICY_REVIEW_REQUIRED" });
    return;
  }
  next();
}
async function requirePortalUser(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const auth = getAuth(req);
  const candidateUserId = auth?.sessionClaims?.userId || auth?.userId;
  const clerkUserId = typeof candidateUserId === "string" ? candidateUserId : undefined;
  if (!clerkUserId) { res.status(401).json({ error: "Unauthorized" }); return; }
  try {
    let [user] = await db.select().from(portalUsersTable).where(eq(portalUsersTable.clerkUserId, clerkUserId));
    if (
      user
      && user.role !== "admin"
      && user.status === "active"
      && isConfiguredAdminEmail({
        configuredEmail: process.env.PORTAL_BOOTSTRAP_ADMIN_EMAIL,
        verifiedEmail: user.verifiedEmail,
      })
    ) {
      const email = await verifiedEmail(clerkUserId);
      if (isConfiguredAdminEmail({
        configuredEmail: process.env.PORTAL_BOOTSTRAP_ADMIN_EMAIL,
        verifiedEmail: email,
      })) {
        [user] = await db.transaction(async (tx) => {
          const [promoted] = await tx.update(portalUsersTable)
            .set({ role: "admin" })
            .where(and(eq(portalUsersTable.id, user!.id), eq(portalUsersTable.status, "active")))
            .returning();
          if (!promoted) throw new Error("Configured administrator could not be promoted");
          await tx.insert(auditEventsTable).values({
            actorUserId: promoted.id,
            action: "configured_admin_access_restored",
            entityType: "portal_user",
            entityId: promoted.id,
            metadata: { previousRole: user!.role },
          });
          return [promoted];
        });
      }
    }
    if (!user) {
      const email = await verifiedEmail(clerkUserId);
      const configuredProductionAdmin = isConfiguredAdminEmail({
        configuredEmail: process.env.PORTAL_BOOTSTRAP_ADMIN_EMAIL,
        verifiedEmail: email,
      });
      if (configuredProductionAdmin) {
        [user] = await db.transaction(async (tx) => {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${email}, 0))`);
          let [admin] = await tx.select().from(portalUsersTable)
            .where(eq(portalUsersTable.verifiedEmail, email))
            .limit(1);
          if (admin) {
            const previousRole = admin.role;
            const identityChanged = admin.clerkUserId !== clerkUserId;
            [admin] = await tx.update(portalUsersTable)
              .set({ clerkUserId, role: "admin" })
              .where(eq(portalUsersTable.id, admin.id))
              .returning();
            await tx.insert(auditEventsTable).values({
              actorUserId: admin.id,
              action: "configured_admin_access_restored",
              entityType: "portal_user",
              entityId: admin.id,
              metadata: { previousRole, identityChanged },
            });
            return [admin];
          }
          [admin] = await tx.insert(portalUsersTable)
            .values({ clerkUserId, verifiedEmail: email, role: "admin", status: "active" })
            .returning();
          await tx.insert(profilesTable).values({ userId: admin.id });
          await tx.insert(auditEventsTable).values({
            actorUserId: admin.id,
            action: "configured_admin_access_created",
            entityType: "portal_user",
            entityId: admin.id,
            metadata: {},
          });
          return [admin];
        });
      }
      if (user) {
        if (user.status !== "active") { res.status(403).json({ error: "Portal access is not active" }); return; }
        await continueWithPolicyGate(req, res, next, user);
        return;
      }
      const [anyUser] = await db.select({ id: portalUsersTable.id }).from(portalUsersTable).limit(1);
      if (!canBootstrapPortalAdmin({
        nodeEnv: process.env.NODE_ENV,
        configuredEmail: process.env.PORTAL_BOOTSTRAP_ADMIN_EMAIL,
        verifiedEmail: email,
        hasAnyPortalUser: Boolean(anyUser),
      })) {
        res.status(403).json({ error: "Redeem an approved invitation before accessing the portal" });
        return;
      }
      [user] = await db.insert(portalUsersTable).values({ clerkUserId, verifiedEmail: email, role: "admin", status: "active" }).returning();
      await db.insert(profilesTable).values({ userId: user.id });
      await seedDevelopmentPortalWorkspace(user.id);
    }
    if (user.status !== "active") { res.status(403).json({ error: "Portal access is not active" }); return; }
    await continueWithPolicyGate(req, res, next, user);
  } catch { res.status(503).json({ error: "Unable to verify Clerk email; portal access cannot be established" }); }
}
function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (req.portalUser?.role !== "admin") { res.status(403).json({ error: "Admin access required" }); return; }
  next();
}

router.get("/legal-policies", async (_req, res): Promise<void> => {
  await db.transaction(persistLegalPolicyRelease);
  res.setHeader("Cache-Control", "no-store");
  res.json(GetLegalPoliciesResponse.parse(currentLegalPolicies));
});
router.get("/legal-policies/:versionId", async (req, res): Promise<void> => {
  const params = GetLegalPolicyVersionParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid policy version" }); return; }
  const current = currentLegalPolicies.find(policy => policy.id === params.data.versionId);
  if (current) { res.json(GetLegalPolicyVersionResponse.parse(current)); return; }
  const [version] = await db.select().from(legalPolicyVersionsTable).where(eq(legalPolicyVersionsTable.id, params.data.versionId)).limit(1);
  if (!version) { res.status(404).json({ error: "Policy version not found" }); return; }
  res.json(GetLegalPolicyVersionResponse.parse({ ...version, requiresReview: false }));
});
router.get("/portal/legal-policies", requirePortalUser, async (req: AuthedRequest, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  res.json(GetMyLegalPolicyStatusResponse.parse(await getLegalPolicyStatus(req.portalUser!)));
});
router.post("/portal/legal-policies", requirePortalUser,
  rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false }),
  async (req: AuthedRequest, res): Promise<void> => {
    const body = AcceptLegalPoliciesBody.safeParse(req.body);
    if (!body.success) { res.status(400).json({ error: "Accept the terms and acceptable-use policy and acknowledge the privacy notice" }); return; }
    try {
      await db.transaction(tx => recordLegalPolicyAcceptance(tx, req.portalUser!, body.data.versionIds, null));
    } catch (error) {
      if (!(error instanceof StalePolicyReleaseError)) throw error;
      res.status(409).json({ error: "The policy release changed. Reload and review the current policies." }); return;
    }
    res.json(AcceptLegalPoliciesResponse.parse(await getLegalPolicyStatus(req.portalUser!)));
  });
router.get("/admin/members/:userId/legal-policies", requirePortalUser, requireAdmin, async (req: AuthedRequest, res): Promise<void> => {
  const params = GetMemberLegalPolicyStatusParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid member" }); return; }
  const [member] = await db.select().from(portalUsersTable).where(eq(portalUsersTable.id, params.data.userId)).limit(1);
  if (!member) { res.status(404).json({ error: "Member not found" }); return; }
  res.setHeader("Cache-Control", "no-store");
  res.json(GetMemberLegalPolicyStatusResponse.parse(await getLegalPolicyStatus(member)));
});

router.get("/portal/me", requirePortalUser, async (req: AuthedRequest, res: Response): Promise<void> => {
  const user = req.portalUser!;
  const [profile, assignments, complianceRecords, documents, disciplineRows, titleRows, integrations, auditEvents, avatarLink] = await Promise.all([
    db.select().from(profilesTable).where(eq(profilesTable.userId, user.id)),
    db.select().from(assignmentsTable).where(eq(assignmentsTable.userId, user.id)),
    db.select().from(complianceRecordsTable).where(eq(complianceRecordsTable.userId, user.id)),
    db.select().from(documentsTable).where(eq(documentsTable.ownerUserId, user.id)),
    db.select({ name: disciplinesTable.name }).from(userDisciplinesTable).innerJoin(disciplinesTable, eq(userDisciplinesTable.disciplineId, disciplinesTable.id)).where(eq(userDisciplinesTable.userId, user.id)),
    db.select({ name: titlesTable.name }).from(userTitlesTable).innerJoin(titlesTable, eq(userTitlesTable.titleId, titlesTable.id)).where(eq(userTitlesTable.userId, user.id)),
    db.select().from(integrationAdaptersTable),
    db.select().from(auditEventsTable).where(eq(auditEventsTable.actorUserId, user.id)).orderBy(desc(auditEventsTable.createdAt)).limit(25),
    db.select().from(avatarAssignmentsTable).where(eq(avatarAssignmentsTable.userId, user.id)),
  ]);
  const avatarAssignment = avatarLink[0];
  const [agent] = avatarAssignment ? await db.select().from(avatarAgentsTable).where(eq(avatarAgentsTable.id, avatarAssignment.avatarAgentId)) : [];
  const assets = agent
    ? (await db.select().from(avatarAssetsTable).where(and(
        eq(avatarAssetsTable.avatarAgentId, agent.id),
        eq(avatarAssetsTable.status, "active"),
      ))).map(avatarAssetView)
    : [];
  const integrationViews = integrations
    .filter((integration) => {
      const provider = integration.provider as IntegrationProvider;
      return integrationProviders[provider]?.workspace && canRoleAccessProvider(user.role, provider);
    })
    .map((integration) => integrationView(integration, false));
  const payroll = integrationViews.find((integration) => integration.provider === "payroll");
  const payrollConfigured = payroll?.status === "configurable" && payroll.healthStatus !== "unavailable";
  const paySummary = payrollConfigured
    ? { status: "available" as const, message: "Payroll is connected. The portal shows status only; financial records remain in the provider.", provider: payroll!.label, launchUrl: payroll!.launchUrl }
    : payroll?.status === "configurable"
      ? { status: "unavailable" as const, message: "Payroll is temporarily unavailable. Your financial records remain with the provider. Please try again later.", provider: payroll.label, launchUrl: null }
      : { status: "not_configured" as const, message: "Payroll connection is not configured.", provider: null, launchUrl: null };
  res.json(GetPortalMeResponse.parse({ id: user.id, verifiedEmail: user.verifiedEmail, role: user.role, status: user.status, profile: profile[0] ?? { displayName: "", bio: null, timezone: null }, disciplines: disciplineRows.map((row) => row.name), titles: titleRows.map((row) => row.name), assignments, complianceRecords, documents: documents.map((document) => documentView(document, document.status === "approved")), avatar: agent ? { ...agent, assets } : null, integrations: integrationViews, auditEvents, paySummary }));
});
router.patch("/portal/profile", requirePortalUser, async (req: AuthedRequest, res: Response): Promise<void> => {
  const parsed = UpdatePortalProfileBody.safeParse(req.body); if (!parsed.success) { res.status(400).json({ error: "Invalid profile" }); return; }
  const [profile] = await db.update(profilesTable).set(parsed.data).where(eq(profilesTable.userId, req.portalUser!.id)).returning();
  await audit(req.portalUser!.id, "profile_updated", "profile", profile.id, { fields: Object.keys(parsed.data) });
  res.json(UpdatePortalProfileResponse.parse(profile));
});
router.patch("/portal/assignments/:id", requirePortalUser, async (req: AuthedRequest, res: Response): Promise<void> => {
  const params = UpdatePortalAssignmentParams.safeParse(req.params), body = UpdatePortalAssignmentBody.safeParse(req.body);
  if (!params.success || !body.success) { res.status(400).json({ error: "Invalid assignment update" }); return; }
  const [assignment] = await db.update(assignmentsTable).set(body.data).where(and(eq(assignmentsTable.id, params.data.id), eq(assignmentsTable.userId, req.portalUser!.id))).returning();
  if (!assignment) { res.status(404).json({ error: "Assignment not found" }); return; }
  await audit(req.portalUser!.id, "assignment_updated", "assignment", assignment.id, { status: assignment.status });
  res.json(UpdatePortalAssignmentResponse.parse(assignment));
});
router.post("/portal/documents", requirePortalUser, async (req: AuthedRequest, res: Response): Promise<void> => {
  const body = CreatePortalDocumentBody.safeParse(req.body); if (!body.success) { res.status(400).json({ error: "Invalid document metadata" }); return; }
  const metadata = validateDocumentMetadata({
    name: body.data.fileName,
    size: body.data.sizeBytes,
    contentType: body.data.contentType,
  });
  if (!metadata) {
    res.status(400).json({ error: "Invalid document metadata" });
    return;
  }
  const document = await db.transaction(async (tx) => {
    const [grant] = await tx.select().from(documentUploadGrantsTable)
      .where(and(
        eq(documentUploadGrantsTable.id, body.data.uploadId),
        eq(documentUploadGrantsTable.ownerUserId, req.portalUser!.id),
      ))
      .limit(1);
    if (
      !grant
      || grant.status !== "uploaded"
      || grant.fileName !== metadata.fileName
      || grant.contentType !== metadata.contentType
      || Number(grant.sizeBytes) !== metadata.sizeBytes
      || !grant.contentSha256
      || grant.validationCode !== "type_signature_verified"
      || grant.expiresAt.getTime() <= Date.now()
    ) return null;
    const [reserved] = await tx.update(documentUploadGrantsTable)
      .set({ status: "finalized", finalizedAt: new Date() })
      .where(and(
        eq(documentUploadGrantsTable.id, grant.id),
        eq(documentUploadGrantsTable.status, "uploaded"),
        gt(documentUploadGrantsTable.expiresAt, new Date()),
      ))
      .returning();
    if (!reserved) return null;
    const [intakeInvitation] = await tx.select({ intakeSubmissionId: invitationsTable.intakeSubmissionId })
      .from(invitationsTable)
      .where(and(
        eq(invitationsTable.redeemedByUserId, req.portalUser!.id),
        isNotNull(invitationsTable.intakeSubmissionId),
      ))
      .orderBy(desc(invitationsTable.consumedAt))
      .limit(1);
    const [created] = await tx.insert(documentsTable).values({
      ownerUserId: req.portalUser!.id,
      intakeSubmissionId: intakeInvitation?.intakeSubmissionId ?? null,
      uploadGrantId: grant.id,
      objectPath: grant.objectPath,
      fileName: grant.fileName,
      contentType: grant.contentType,
      sizeBytes: grant.sizeBytes,
      status: "quarantined",
      contentSha256: grant.contentSha256,
      validationCode: grant.validationCode,
    }).returning();
    return created;
  });
  if (!document) {
    res.status(409).json({ error: "The upload is incomplete, expired, or already finalized" });
    return;
  }
  await audit(req.portalUser!.id, "document_quarantined", "document", document.id, {
    contentType: document.contentType,
    sizeBytes: Number(document.sizeBytes),
  });
  res.status(201).json(CreatePortalDocumentResponse.parse(documentView(document, false)));
});

router.get("/admin/documents", requirePortalUser, requireAdmin, async (_req, res): Promise<void> => {
  const rows = await db.select({
    document: documentsTable,
    ownerEmail: portalUsersTable.verifiedEmail,
  }).from(documentsTable)
    .innerJoin(portalUsersTable, eq(portalUsersTable.id, documentsTable.ownerUserId))
    .orderBy(desc(documentsTable.createdAt))
    .limit(250);
  res.json(GetAdminDocumentsResponse.parse(rows.map(({ document, ownerEmail }) => ({
    ...documentView(document, document.status !== "rejected"),
    ownerUserId: document.ownerUserId,
    ownerEmail,
  }))));
});

router.patch("/admin/documents/:id", requirePortalUser, requireAdmin, async (req: AuthedRequest, res): Promise<void> => {
  const params = ReviewAdminDocumentParams.safeParse(req.params);
  const body = ReviewAdminDocumentBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Invalid review decision" });
    return;
  }
  const status = body.data.decision === "approve" ? "approved" : "rejected";
  const note = body.data.note?.trim() || null;
  const [document] = await db.update(documentsTable).set({
    status,
    reviewedByUserId: req.portalUser!.id,
    reviewedAt: new Date(),
    reviewNote: note,
    updatedAt: new Date(),
  }).where(and(eq(documentsTable.id, params.data.id), eq(documentsTable.status, "quarantined"))).returning();
  if (!document) {
    res.status(409).json({ error: "Only quarantined documents can be reviewed" });
    return;
  }
  const [owner] = await db.select({ ownerEmail: portalUsersTable.verifiedEmail })
    .from(portalUsersTable).where(eq(portalUsersTable.id, document.ownerUserId)).limit(1);
  if (!owner) {
    res.status(404).json({ error: "Document owner not found" });
    return;
  }
  await audit(req.portalUser!.id, status === "approved" ? "document_approved" : "document_rejected", "document", document.id, {
    previousStatus: "quarantined",
    status,
    noteProvided: Boolean(note),
  });
  res.json(ReviewAdminDocumentResponse.parse({
    ...documentView(document, status === "approved"),
    ownerUserId: document.ownerUserId,
    ownerEmail: owner.ownerEmail,
  }));
});
router.get("/admin/overview", requirePortalUser, requireAdmin, async (_req, res): Promise<void> => {
  const [[users], [pending], [assignmentCount], [avatarCount], members, intakeRows, agents, assignmentRecords, complianceRecords, integrations, auditEvents, invitationRows, deliveryRows] = await Promise.all([
    db.select({ value: count() }).from(portalUsersTable), db.select({ value: count() }).from(intakeSubmissionsTable).where(eq(intakeSubmissionsTable.status, "submitted")), db.select({ value: count() }).from(assignmentsTable), db.select({ value: count() }).from(avatarAgentsTable),
    db.select({ id: portalUsersTable.id, role: portalUsersTable.role, status: portalUsersTable.status, profile: profilesTable }).from(portalUsersTable).innerJoin(profilesTable, eq(profilesTable.userId, portalUsersTable.id)),
    db.select().from(intakeSubmissionsTable).orderBy(desc(intakeSubmissionsTable.createdAt)), db.select().from(avatarAgentsTable), db.select().from(assignmentsTable), db.select().from(complianceRecordsTable), db.select().from(integrationAdaptersTable), db.select().from(auditEventsTable).orderBy(desc(auditEventsTable.createdAt)).limit(50),
    db.select().from(invitationsTable).orderBy(desc(invitationsTable.createdAt)), db.select().from(invitationDeliveriesTable).orderBy(desc(invitationDeliveriesTable.createdAt)),
  ]);
  const avatarCatalog = await Promise.all(agents.map(async (agent) => {
    const assets = (await db.select().from(avatarAssetsTable).where(eq(avatarAssetsTable.avatarAgentId, agent.id))).map(avatarAssetView);
    return {
      id: agent.id,
      identity: agent.identity,
      title: agent.title,
      sourceMetadata: { managed: true, managedAssetCount: assets.length, storage: "private" },
      assets,
    };
  }));
  const deliveryByInvitation = new Map<string, typeof invitationDeliveriesTable.$inferSelect>();
  for (const delivery of deliveryRows) if (!deliveryByInvitation.has(delivery.invitationId)) deliveryByInvitation.set(delivery.invitationId, delivery);
  const invitationByIntake = new Map<string, typeof invitationsTable.$inferSelect>();
  for (const invite of invitationRows) if (invite.intakeSubmissionId && !invitationByIntake.has(invite.intakeSubmissionId)) invitationByIntake.set(invite.intakeSubmissionId, invite);
  const intakes = intakeRows.map((intake) => {
    const invite = invitationByIntake.get(intake.id);
    return intakeView(intake, invite, invite ? deliveryByInvitation.get(invite.id) : undefined);
  });
  res.json(GetAdminOverviewResponse.parse({ users: users.value, pendingIntakes: pending.value, assignments: assignmentCount.value, avatars: avatarCount.value, members, intakes, avatarCatalog, assignmentRecords, complianceRecords, integrations: integrations.map((integration) => integrationView(integration, true)), auditEvents }));
});
router.patch("/admin/integrations/:provider", requirePortalUser, requireAdmin, async (req: AuthedRequest, res: Response): Promise<void> => {
  const params = UpdateAdminIntegrationParams.safeParse(req.params);
  const body = UpdateAdminIntegrationBody.safeParse(req.body);
  if (!params.success || !body.success || !isIntegrationProvider(params.data.provider)) {
    res.status(400).json({ error: "Invalid integration configuration" });
    return;
  }
  if (Object.keys(req.body ?? {}).some(isSensitiveConfigurationField)) {
    res.status(400).json({ error: "Credentials are not accepted here. Configure authentication with the provider." });
    return;
  }
  const provider = params.data.provider;
  const existing = await db.select().from(integrationAdaptersTable).where(eq(integrationAdaptersTable.provider, provider)).limit(1);
  if (!existing[0]) {
    res.status(404).json({ error: "Integration provider not found" });
    return;
  }
  const enabled = body.data.enabled !== false;
  const submittedUrl = body.data.launchUrl?.trim() || null;
  let launchUrl: string | null = null;
  if (enabled && !launchUrl) {
    if (!submittedUrl) {
      res.status(400).json({ error: "A secure provider URL is required when connecting an integration" });
      return;
    }
    try {
      launchUrl = normalizeProviderLaunchUrl(provider, submittedUrl);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Provider URL is not approved" });
      return;
    }
  }
  const [updated] = await db.update(integrationAdaptersTable).set({
    status: enabled ? "configurable" : "disconnected",
    // Preserve the latest audit cooldown atomically, even if a probe finished after the read above.
    metadata: sql`${JSON.stringify(enabled
      ? { configurable: true, launchUrl, capability: integrationProviders[provider].capability }
      : { configurable: true })}::jsonb || jsonb_build_object('health',
        jsonb_build_object('healthLastAuditAt', ${integrationAdaptersTable.metadata}->'health'->'healthLastAuditAt'))`,
  }).where(eq(integrationAdaptersTable.provider, provider)).returning();
  await audit(req.portalUser!.id, enabled ? "integration_configured" : "integration_disconnected", "integration", provider, {
    provider,
    capability: integrationProviders[provider].capability,
    hasLaunchUrl: Boolean(launchUrl),
  });
  res.json(UpdateAdminIntegrationResponse.parse(integrationView(updated)));
});
const integrationLaunchLimit = rateLimit({
  windowMs: 60_000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: AuthedRequest) => req.portalUser!.id,
});
router.get("/portal/provider-summaries/:provider", requirePortalUser, integrationLaunchLimit, async (req: AuthedRequest, res: Response): Promise<void> => {
  res.set("Cache-Control", "private, no-store");
  const params = GetPortalProviderSummaryParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid summary provider" });
    return;
  }
  const { provider } = params.data;
  const user = req.portalUser!;
  if (!canRoleAccessProvider(user.role, provider)) {
    await audit(user.id, "integration_read_denied", "integration", provider, { reason: "role_not_allowed" });
    res.status(403).json({ error: "This provider is not available for your portal role." });
    return;
  }
  const [connection] = await db.select().from(integrationAdaptersTable).where(eq(integrationAdaptersTable.provider, provider)).limit(1);
  if (connection && visibleHealthStatus({ status: connection.status, ...readHealthState(connection.metadata) }) === "unavailable") {
    res.json(GetPortalProviderSummaryResponse.parse({ provider, status: "unavailable", courses: [], meetings: [] }));
    return;
  }
  try {
    const summary = await readProviderSummary(provider, user, connection);
    res.json(GetPortalProviderSummaryResponse.parse(summary));
  } catch (error) {
    await audit(user.id, "integration_read_failed", "integration", provider, {
      reason: error instanceof ProviderReadError ? error.reason : "upstream_failed",
    });
    res.json(GetPortalProviderSummaryResponse.parse({ provider, status: "unavailable", courses: [], meetings: [] }));
  }
});
router.get("/portal/integrations/:provider/launch", requirePortalUser, integrationLaunchLimit, async (req: AuthedRequest, res: Response): Promise<void> => {
  const providerName = String(req.params.provider);
  if (!isIntegrationProvider(providerName)) {
    res.status(404).json({ error: "Integration provider not found" });
    return;
  }
  if (!canRoleAccessProvider(req.portalUser!.role, providerName)) {
    await audit(req.portalUser!.id, "integration_launch_denied", "integration", providerName, {
      provider: providerName,
      reason: "role_not_allowed",
    });
    res.status(403).json({ error: "This provider is not available for your portal role." });
    return;
  }
  const [integration] = await db.select().from(integrationAdaptersTable).where(eq(integrationAdaptersTable.provider, providerName)).limit(1);
  const view = integration ? integrationView(integration, true) : null;
  if (!view || view.status !== "configurable" || !view.launchUrl) {
    await audit(req.portalUser!.id, "integration_launch_failed", "integration", providerName, {
      provider: providerName,
      reason: "not_configured",
    });
    res.status(409).json({ error: "This provider is not configured. Contact an administrator." });
    return;
  }
  if (view.healthStatus === "unavailable") {
    res.status(503).json({ error: "This provider is temporarily unavailable. Please try again later." });
    return;
  }
  if (providerName === "cna_buddy") {
    const [profile] = await db
      .select()
      .from(profilesTable)
      .where(eq(profilesTable.userId, req.portalUser!.id))
      .limit(1);
    const displayName = profile?.displayName?.trim() || "";
    const [firstName, ...lastNameParts] = displayName.split(/\s+/).filter(Boolean);
    const cnaBuddyRole = cnaBuddyRoleForPortalRole(req.portalUser!.role);

    let assertion: string;
    try {
      assertion = mintCnaBuddySsoAssertion({
        hchcusaUserId: req.portalUser!.id,
        email: req.portalUser!.verifiedEmail,
        firstName: firstName || "HCHC",
        lastName: lastNameParts.join(" ") || "Member",
        cnaBuddyRole,
        sourceRole: req.portalUser!.role,
      });
    } catch {
      await audit(req.portalUser!.id, "integration_launch_failed", "integration", providerName, {
        provider: providerName,
        reason: "sso_not_configured",
      });
      res.status(503).json({
        error: "CNA Buddy single sign-on is not configured yet. Contact an administrator.",
      });
      return;
    }

    await audit(req.portalUser!.id, "integration_launch_requested", "integration", providerName, {
      provider: providerName,
      capability: integrationProviders[providerName].capability,
      cnaBuddyRole,
    });
    res.redirect(302, buildCnaBuddySsoRedirect(assertion));
    return;
  }
  await audit(req.portalUser!.id, "integration_launch_requested", "integration", providerName, {
    provider: providerName,
    capability: integrationProviders[providerName].capability,
  });
  res.redirect(302, view.launchUrl);
});
router.post("/admin/intakes", requirePortalUser, requireAdmin, async (req: AuthedRequest, res: Response): Promise<void> => {
  const body = CreateAdminIntakeBody.safeParse(req.body); if (!body.success) { res.status(400).json({ error: "Invalid intake" }); return; }
  const applicantEmail = body.data.applicantEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(applicantEmail)) { res.status(400).json({ error: "Invalid applicant email" }); return; }
  const [item] = await db.insert(intakeSubmissionsTable).values({ applicantEmail, formType: body.data.formType, data: body.data.data ?? {} }).returning();
  await audit(req.portalUser!.id, "intake_created", "intake_submission", item.id, { status: item.status });
  res.status(201).json(CreateAdminIntakeResponse.parse(intakeView(item)));
});
router.patch("/admin/intakes/:id", requirePortalUser, requireAdmin, async (req: AuthedRequest, res: Response): Promise<void> => {
  const params = UpdateAdminIntakeParams.safeParse(req.params), body = UpdateAdminIntakeBody.safeParse(req.body); if (!params.success || !body.success) { res.status(400).json({ error: "Invalid intake update" }); return; }
  const item = await db.transaction(async (tx) => {
    await tx.execute(sql`select id from intake_submissions where id = ${params.data.id} for update`);
    const [updated] = await tx.update(intakeSubmissionsTable).set({
      status: body.data.status,
      reviewedByUserId: req.portalUser!.id,
      reviewedAt: new Date(),
    }).where(eq(intakeSubmissionsTable.id, params.data.id)).returning();
    if (!updated) return undefined;
    if (updated.status === "rejected") {
      const [invitation] = await tx.select().from(invitationsTable)
        .where(eq(invitationsTable.intakeSubmissionId, updated.id))
        .limit(1);
      if (invitation) {
        if (!invitation.consumedAt) {
          await tx.update(invitationsTable).set({ consumedAt: new Date() })
            .where(eq(invitationsTable.id, invitation.id));
        }
        await tx.insert(auditEventsTable).values({
          actorUserId: req.portalUser!.id,
          action: "invitation_revoked",
          entityType: "invitation",
          entityId: invitation.id,
          metadata: { intakeSubmissionId: updated.id, reason: "intake_rejected" },
        });
        if (invitation.redeemedByUserId) {
          const [suspended] = await tx.update(portalUsersTable)
            .set({ status: "suspended" })
            .where(eq(portalUsersTable.id, invitation.redeemedByUserId))
            .returning({ id: portalUsersTable.id });
          if (suspended) {
            await tx.insert(auditEventsTable).values({
              actorUserId: req.portalUser!.id,
              action: "portal_access_suspended",
              entityType: "portal_user",
              entityId: suspended.id,
              metadata: { intakeSubmissionId: updated.id, reason: "intake_rejected" },
            });
          }
        }
      }
    }
    await tx.insert(auditEventsTable).values({
      actorUserId: req.portalUser!.id,
      action: "intake_updated",
      entityType: "intake_submission",
      entityId: updated.id,
      metadata: { status: updated.status },
    });
    return updated;
  });
  if (!item) { res.status(404).json({ error: "Intake not found" }); return; }
  let invite: typeof invitationsTable.$inferSelect | undefined;
  let delivery: typeof invitationDeliveriesTable.$inferSelect | undefined;
  if (item.status === "approved") {
    [invite] = await db.select().from(invitationsTable).where(eq(invitationsTable.intakeSubmissionId, item.id)).orderBy(desc(invitationsTable.createdAt)).limit(1);
    if (invite) [delivery] = await db.select().from(invitationDeliveriesTable).where(eq(invitationDeliveriesTable.invitationId, invite.id)).orderBy(desc(invitationDeliveriesTable.createdAt)).limit(1);
    if (!canReuseIntakeInvitation({
      consumedAt: invite?.consumedAt,
      deliveryStatus: delivery?.status,
      deliveryCreatedAt: delivery?.createdAt,
    })) {
      const result = await createAndDeliverInvitation({
        actorUserId: req.portalUser!.id,
        email: item.applicantEmail,
        role: "etm",
        expiresInHours: 168,
        intakeSubmissionId: item.id,
        forceRetry: true,
      });
      invite = result.invite;
      delivery = result.delivery;
    }
  }
  res.json(UpdateAdminIntakeResponse.parse(intakeView(item, invite, delivery)));
});
router.post("/admin/invitations", requirePortalUser, requireAdmin, async (req: AuthedRequest, res: Response): Promise<void> => {
  const body = CreateAdminInvitationBody.safeParse(req.body); if (!body.success) { res.status(400).json({ error: "Invalid invitation" }); return; }
  const email = body.data.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { res.status(400).json({ error: "Invalid invitation email" }); return; }
  const result = await createAndDeliverInvitation({ actorUserId: req.portalUser!.id, email, role: body.data.role ?? "etm", expiresInHours: body.data.expiresInHours ?? 168 });
  res.status(201).json(CreateAdminInvitationResponse.parse({
    id: result.invite.id,
    expiresAt: result.invite.expiresAt,
    invitationToken: result.token!,
    deliveryStatus: result.delivery.status,
    deliveryProvider: result.delivery.provider,
    failureCode: result.delivery.failureCode,
  }));
});
router.get("/portal/updates", requirePortalUser, async (req: AuthedRequest, res: Response): Promise<void> => {
  const [rows, [unread]] = await Promise.all([
    db.select({
      update: appUpdatesTable,
      publishedByName: profilesTable.displayName,
      readAt: updateReadsTable.readAt,
    }).from(appUpdatesTable)
      .leftJoin(profilesTable, eq(profilesTable.userId, appUpdatesTable.publishedBy))
      .leftJoin(updateReadsTable, and(
        eq(updateReadsTable.updateId, appUpdatesTable.id),
        eq(updateReadsTable.userId, req.portalUser!.id),
      ))
      .orderBy(desc(appUpdatesTable.publishedAt))
      .limit(100),
    db.select({ value: count() }).from(appUpdatesTable)
      .leftJoin(updateReadsTable, and(
        eq(updateReadsTable.updateId, appUpdatesTable.id),
        eq(updateReadsTable.userId, req.portalUser!.id),
      ))
      .where(isNull(updateReadsTable.userId)),
  ]);
  const updates = rows.map(({ update, publishedByName, readAt }) => ({
    id: update.id,
    title: update.title,
    summary: update.summary,
    details: update.details,
    link: update.link,
    deploymentId: update.deploymentId,
    publishedAt: update.publishedAt,
    publishedByName: publishedByName ?? "HCHC Administration",
    read: Boolean(readAt),
  }));
  res.json(GetPortalUpdatesResponse.parse({
    updates,
    unreadCount: unread.value,
  }));
});
router.post("/portal/updates/:id/read", requirePortalUser, async (req: AuthedRequest, res: Response): Promise<void> => {
  const params = MarkPortalAppUpdateReadParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid update" }); return; }
  const [update] = await db.select({ id: appUpdatesTable.id })
    .from(appUpdatesTable).where(eq(appUpdatesTable.id, params.data.id)).limit(1);
  if (!update) { res.status(404).json({ error: "Update not found" }); return; }
  await db.insert(updateReadsTable).values({
    userId: req.portalUser!.id,
    updateId: update.id,
  }).onConflictDoNothing({ target: [updateReadsTable.userId, updateReadsTable.updateId] });
  res.json(MarkPortalAppUpdateReadResponse.parse({ read: true }));
});
router.get("/admin/updates", requirePortalUser, requireAdmin, async (req: AuthedRequest, res: Response): Promise<void> => {
  const query = GetAdminAppUpdatesQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Invalid deployment identifier" }); return; }
  const [updates, batches] = await Promise.all([
    db.select({ update: appUpdatesTable, publisherName: profilesTable.displayName })
      .from(appUpdatesTable)
      .leftJoin(profilesTable, eq(profilesTable.userId, appUpdatesTable.publishedBy))
      .orderBy(desc(appUpdatesTable.publishedAt))
      .limit(100),
    db.select({ batch: updateEmailBatchesTable, publisherName: profilesTable.displayName })
      .from(updateEmailBatchesTable)
      .leftJoin(profilesTable, eq(profilesTable.userId, updateEmailBatchesTable.publishedBy))
      .orderBy(desc(updateEmailBatchesTable.createdAt))
      .limit(100),
  ]);
  const batchByUpdate = new Map(batches.map(({ batch, publisherName }) => [batch.updateId, {
    id: batch.id,
    publisherName: publisherName || "HCHC Administration",
    status: batch.status,
    recipientCount: batch.recipientCount,
    sentCount: batch.sentCount,
    failedCount: batch.failedCount,
    skippedCount: batch.skippedCount,
    createdAt: batch.createdAt,
    completedAt: batch.completedAt,
  }]));
  const updateViews = updates.map(({ update, publisherName }) => ({
    id: update.id,
    title: update.title,
    summary: update.summary,
    details: update.details,
    link: update.link,
    deploymentId: update.deploymentId,
    publishedAt: update.publishedAt,
    publishedByName: publisherName || "HCHC Administration",
    read: false,
    emailBatch: batchByUpdate.get(update.id) ?? null,
  }));
  res.json(GetAdminAppUpdatesResponse.parse({
    updates: updateViews,
    deploymentReminder: updates.length === 0 || updates[0].update.deploymentId !== query.data.deploymentId,
  }));
});
router.post("/admin/updates", requirePortalUser, requireAdmin, rateLimit({ windowMs: 60 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false }), async (req: AuthedRequest, res: Response): Promise<void> => {
  const body = PublishAdminAppUpdateBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid update content" }); return; }
  const normalized = {
    ...body.data,
    title: body.data.title.trim(),
    summary: body.data.summary.trim(),
    details: body.data.details?.trim() || null,
    link: body.data.link?.trim() || null,
    deploymentId: body.data.deploymentId.trim(),
  };
  const validated = PublishAdminAppUpdateBody.safeParse(normalized);
  if (!validated.success) { res.status(400).json({ error: "Title and summary must contain text" }); return; }
  if (!validated.data.confirmedNoPatientHealthInformation) {
    res.status(400).json({ error: "Confirm that the update contains no patient health information" });
    return;
  }

  const recipients = validated.data.sendEmail
    ? await db.select({ id: portalUsersTable.id }).from(portalUsersTable).where(and(
      eq(portalUsersTable.role, "etm"),
      eq(portalUsersTable.status, "active"),
      eq(portalUsersTable.updateEmailsEnabled, true),
    ))
    : [];
  if (recipients.length > maxUpdateEmailRecipients) {
    res.status(409).json({ error: `Email delivery is limited to ${maxUpdateEmailRecipients} active recipients per update` });
    return;
  }

  const result = await db.transaction(async (tx) => {
    const [update] = await tx.insert(appUpdatesTable).values({
      title: validated.data.title,
      summary: validated.data.summary,
      details: validated.data.details ?? null,
      link: validated.data.link ?? null,
      deploymentId: validated.data.deploymentId,
      publishedBy: req.portalUser!.id,
    }).returning();
    let batch: typeof updateEmailBatchesTable.$inferSelect | null = null;
    if (validated.data.sendEmail) {
      const [createdBatch] = await tx.insert(updateEmailBatchesTable).values({
        updateId: update.id,
        publishedBy: req.portalUser!.id,
        recipientCount: recipients.length,
      }).returning();
      if (!createdBatch) throw new Error("Update email batch was not created");
      batch = createdBatch;
      if (recipients.length > 0) {
        await tx.insert(updateEmailDeliveriesTable).values(recipients.map(({ id }) => ({
          batchId: createdBatch.id,
          recipientUserId: id,
          status: "queued" as const,
        })));
      }
    }
    await tx.insert(auditEventsTable).values({
      actorUserId: req.portalUser!.id,
      action: "app_update_published",
      entityType: "app_update",
      entityId: update.id,
      metadata: {
        deploymentId: update.deploymentId,
        sendEmail: validated.data.sendEmail,
        recipientCount: recipients.length,
        confirmedNoPatientHealthInformation: true,
      },
    });
    const [publisher] = await tx.select({ displayName: profilesTable.displayName })
      .from(profilesTable).where(eq(profilesTable.userId, req.portalUser!.id)).limit(1);
    return { update, batch, publisherName: publisher?.displayName || "HCHC Administration" };
  });

  const updateView = {
    id: result.update.id,
    title: result.update.title,
    summary: result.update.summary,
    details: result.update.details,
    link: result.update.link,
    deploymentId: result.update.deploymentId,
    publishedAt: result.update.publishedAt,
    publishedByName: result.publisherName,
    read: false,
  };
  const emailBatch = result.batch ? {
    id: result.batch.id,
    publisherName: result.publisherName,
    status: result.batch.status,
    recipientCount: result.batch.recipientCount,
    sentCount: result.batch.sentCount,
    failedCount: result.batch.failedCount,
    skippedCount: result.batch.skippedCount,
    createdAt: result.batch.createdAt,
    completedAt: result.batch.completedAt,
  } : null;
  res.status(201).json(PublishAdminAppUpdateResponse.parse({ update: updateView, emailBatch }));
});
const updateUnsubscribeHtml = (token: string, complete = false) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HCHC update email preferences</title><body style="font-family:Arial,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem;color:#18363b"><h1>${complete ? "Email preference updated" : "Unsubscribe from update emails"}</h1><p>${complete ? "You will no longer receive HCHC update emails. Dashboard alerts remain enabled." : "This only stops update emails. Dashboard alerts will remain enabled."}</p>${complete ? "" : `<form method="post" action="/api/portal/update-emails/unsubscribe"><input type="hidden" name="token" value="${token}"><button type="submit" style="padding:.75rem 1rem;background:#153f43;color:white;border:0;border-radius:.5rem;cursor:pointer">Unsubscribe from update emails</button></form>`}</body></html>`;
function sendUnsubscribePage(res: Response, token: string, complete = false): void {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  res.type("html").send(updateUnsubscribeHtml(token, complete));
}
router.get("/portal/update-emails/unsubscribe", rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }), async (req, res: Response): Promise<void> => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  let userId: string | null = null;
  try { userId = readUpdateEmailUnsubscribeToken(token); } catch { userId = null; }
  if (!userId) { res.status(400).send("This unsubscribe link is invalid or expired."); return; }
  sendUnsubscribePage(res, token);
});
router.post("/portal/update-emails/unsubscribe", rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }), async (req, res: Response): Promise<void> => {
  const tokenValue = typeof req.query.token === "string" ? req.query.token : req.body?.token;
  const parsed = UnsubscribeFromUpdateEmailsBody.safeParse({ token: tokenValue });
  if (!parsed.success) { res.status(400).json({ error: "Invalid unsubscribe request" }); return; }
  let userId: string | null = null;
  try { userId = readUpdateEmailUnsubscribeToken(parsed.data.token); } catch { userId = null; }
  if (!userId) { res.status(400).json({ error: "Invalid unsubscribe request" }); return; }
  await db.update(portalUsersTable).set({ updateEmailsEnabled: false }).where(eq(portalUsersTable.id, userId));
  await db.insert(auditEventsTable).values({
    actorUserId: userId,
    action: "app_update_email_unsubscribed",
    entityType: "portal_user",
    entityId: userId,
    metadata: {},
  });
  if (req.accepts("html")) { sendUnsubscribePage(res, "", true); return; }
  res.json(UnsubscribeFromUpdateEmailsResponse.parse({ unsubscribed: true }));
});
router.post("/integrations/resend/webhook", rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }), async (req, res): Promise<void> => {
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) { res.status(503).json({ error: "Resend webhook is not configured" }); return; }
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  if (!rawBody) { res.status(400).json({ error: "Invalid webhook payload" }); return; }
  try {
    const event = verifyAndParseResendWebhook({
      rawBody,
      webhookSecret,
      eventId: req.header("svix-id"),
      timestamp: req.header("svix-timestamp"),
      signature: req.header("svix-signature"),
    });
    const result = await db.transaction(async (tx) => {
      const [delivery] = await tx.select().from(invitationDeliveriesTable)
        .where(and(eq(invitationDeliveriesTable.provider, "resend"), eq(invitationDeliveriesTable.providerMessageId, event.messageId)))
        .limit(1);
      if (!delivery) return { matched: false, duplicate: false };
      const [recorded] = await tx.insert(invitationDeliveryEventsTable).values({
        deliveryId: delivery.id,
        provider: "resend",
        providerEventId: event.eventId,
        providerMessageId: event.messageId,
        status: event.status,
        occurredAt: event.occurredAt,
      }).onConflictDoNothing({
        target: [invitationDeliveryEventsTable.provider, invitationDeliveryEventsTable.providerEventId],
      }).returning({ id: invitationDeliveryEventsTable.id });
      if (!recorded) return { matched: true, duplicate: true };

      const shouldApply = !delivery.lastProviderEventAt || event.occurredAt >= delivery.lastProviderEventAt;
      if (shouldApply) {
        await tx.update(invitationDeliveriesTable).set({
          status: event.status,
          deliveredAt: event.status === "delivered" ? event.occurredAt : delivery.deliveredAt,
          lastProviderEventAt: event.occurredAt,
          failureCode: event.status === "delivered" ? null : `resend_${event.status}`,
          failureMessage: event.status === "delivered" ? null : `Resend reported this invitation as ${event.status}`,
          nextAttemptAt: null,
        }).where(eq(invitationDeliveriesTable.id, delivery.id));
      }
      await tx.insert(auditEventsTable).values({
        actorUserId: null,
        action: "invitation_delivery_provider_status",
        entityType: "invitation_delivery",
        entityId: delivery.id,
        metadata: {
          provider: "resend",
          providerEventId: event.eventId,
          providerMessageId: event.messageId,
          status: event.status,
        },
      });
      return { matched: true, duplicate: false };
    });
    res.json(ReceiveResendWebhookResponse.parse(result));
  } catch (error) {
    if (error instanceof EmailDeliveryError) {
      const status = error.code === "unsupported_webhook_event" ? 202 : 401;
      res.status(status).json({ error: error.message });
      return;
    }
    throw error;
  }
});
router.post("/integrations/google/intake", rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false }), async (req, res): Promise<void> => {
  const expectedSecret = process.env.GOOGLE_INTAKE_WEBHOOK_SECRET?.trim();
  if (!expectedSecret) { res.status(503).json({ error: "Google intake webhook is not configured" }); return; }
  if (!safeSecretMatches(req.header("x-intake-webhook-secret"), expectedSecret)) { res.status(401).json({ error: "Invalid webhook credentials" }); return; }
  const body = ReceiveGoogleIntakeBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid intake submission" }); return; }
  try {
    const firstPass = normalizeGoogleIntakePayload(body.data);
    const normalized = {
      ...firstPass,
      externalSubmissionId: canonicalGoogleIntakeSubmissionId(firstPass),
    };
    const autoInvite = shouldAutoInviteGoogleIntake(normalized.formType, "webhook");
    const responseTimestamp = String(normalized.data.timestamp ?? "").trim();
    const [knownResponse] = await db.select().from(intakeSubmissionsTable).where(and(
      eq(intakeSubmissionsTable.formType, normalized.formType),
      or(
        eq(intakeSubmissionsTable.externalSubmissionId, normalized.externalSubmissionId),
        and(
          eq(intakeSubmissionsTable.applicantEmail, normalized.applicantEmail),
          sql`${intakeSubmissionsTable.data}->>'timestamp' = ${responseTimestamp}`,
        ),
      ),
    )).limit(1);
    if (knownResponse) {
      await db.update(intakeSubmissionsTable).set({
        externalSubmissionId: normalized.externalSubmissionId,
        applicantEmail: normalized.applicantEmail,
        data: normalized.data,
      }).where(eq(intakeSubmissionsTable.id, knownResponse.id));
      res.json(ReceiveGoogleIntakeResponse.parse({
        id: knownResponse.id,
        status: knownResponse.status,
        duplicate: true,
      }));
      return;
    }
    const [created] = await db.insert(intakeSubmissionsTable).values({
      applicantEmail: normalized.applicantEmail,
      formType: normalized.formType,
      externalSubmissionId: normalized.externalSubmissionId,
      status: autoInvite ? "approved" : "submitted",
      data: normalized.data,
    }).onConflictDoNothing({
      target: [intakeSubmissionsTable.formType, intakeSubmissionsTable.externalSubmissionId],
    }).returning();
    if (created) {
      await db.update(integrationAdaptersTable).set({
        status: "configurable",
        metadata: {
          source: "google_forms_sheets",
          supportedFormTypes: intakeFormTypes,
          automaticInvitations: autoInvite,
        },
      }).where(eq(integrationAdaptersTable.provider, "google_intake"));
      await audit(null, "intake_received", "intake_submission", created.id, {
        formType: created.formType,
        source: "google_forms_sheets",
        automaticallyApproved: autoInvite,
      });
      if (autoInvite) {
        await createAndDeliverInvitation({
          actorUserId: null,
          email: created.applicantEmail,
          role: "etm",
          expiresInHours: 168,
          intakeSubmissionId: created.id,
        });
      }
      res.status(201).json(ReceiveGoogleIntakeResponse.parse({ id: created.id, status: created.status, duplicate: false }));
      return;
    }
    const [existing] = await db.select().from(intakeSubmissionsTable).where(and(
      eq(intakeSubmissionsTable.formType, normalized.formType),
      eq(intakeSubmissionsTable.externalSubmissionId, normalized.externalSubmissionId),
    ));
    await db.update(intakeSubmissionsTable).set({
      applicantEmail: normalized.applicantEmail,
      data: normalized.data,
    }).where(eq(intakeSubmissionsTable.id, existing.id));
    res.json(ReceiveGoogleIntakeResponse.parse({ id: existing.id, status: existing.status, duplicate: true }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to normalize intake submission";
    res.status(400).json({ error: message });
  }
});
router.post("/admin/avatar-assignments", requirePortalUser, requireAdmin, async (req: AuthedRequest, res: Response): Promise<void> => {
  const body = CreateAdminAvatarAssignmentBody.safeParse(req.body); if (!body.success) { res.status(400).json({ error: "Invalid avatar assignment" }); return; }
  const [item] = await db.insert(avatarAssignmentsTable).values({ ...body.data, assignedByUserId: req.portalUser!.id }).onConflictDoUpdate({ target: avatarAssignmentsTable.userId, set: { avatarAgentId: body.data.avatarAgentId, assignedByUserId: req.portalUser!.id, createdAt: new Date() } }).returning();
  await audit(req.portalUser!.id, "avatar_assigned", "avatar_assignment", item.id, { avatarAgentId: item.avatarAgentId, userId: item.userId });
  res.status(201).json(CreateAdminAvatarAssignmentResponse.parse(item));
});
router.get("/portal/avatar-assets/:id", requirePortalUser, async (req: AuthedRequest, res: Response): Promise<void> => {
  const assetId = String(req.params.id ?? "");
  if (!uuidPattern.test(assetId)) { res.status(404).json({ error: "Avatar asset not found" }); return; }

  const [asset] = await db.select().from(avatarAssetsTable).where(and(
    eq(avatarAssetsTable.id, assetId),
    eq(avatarAssetsTable.status, "active"),
  )).limit(1);
  if (!asset?.objectPath) { res.status(404).json({ error: "Avatar asset not found" }); return; }

  if (req.portalUser!.role !== "admin") {
    const [assignment] = await db.select({ id: avatarAssignmentsTable.id })
      .from(avatarAssignmentsTable)
      .where(and(
        eq(avatarAssignmentsTable.userId, req.portalUser!.id),
        eq(avatarAssignmentsTable.avatarAgentId, asset.avatarAgentId),
      ))
      .limit(1);
    if (!assignment) { res.status(404).json({ error: "Avatar asset not found" }); return; }
  }

  try {
    const file = await objects.getPrivateFile(asset.objectPath);
    if (!file) { res.status(404).json({ error: "Avatar asset not found" }); return; }
    await servePrivateMedia(req, res, file, asset);
  } catch (error) {
    req.log.error({ err: error, avatarAssetId: asset.id }, "Private Avatar asset serving failed");
    if (!res.headersSent) res.status(503).json({ error: "Avatar asset storage is unavailable" });
    else res.destroy();
  }
});
router.post("/invitations/preview", rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false }), async (req, res): Promise<void> => {
  const body = PreviewInvitationBody.safeParse(req.body); if (!body.success) { res.status(404).json({ error: "Invitation not found" }); return; }
  const [item] = await db.select().from(invitationsTable).where(and(eq(invitationsTable.tokenHash, sha256(body.data.token)), gt(invitationsTable.expiresAt, new Date()), isNull(invitationsTable.consumedAt)));
  if (!item) { res.status(404).json({ error: "Invitation not found" }); return; }
  res.json(PreviewInvitationResponse.parse({
    role: item.intakeSubmissionId ? "etm" : item.role,
    expiresAt: item.expiresAt,
  }));
});
router.post("/invitations/redeem", rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false }), async (req, res): Promise<void> => {
  const body = RedeemInvitationBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Explicit policy acceptance and a valid invitation are required" }); return; }
  const auth = getAuth(req);
  const candidateUserId = auth?.sessionClaims?.userId || auth?.userId;
  const clerkUserId = typeof candidateUserId === "string" ? candidateUserId : undefined;
  if (!clerkUserId) { res.status(401).json({ error: "Sign in before redeeming this invitation" }); return; }
  if (!matchesCurrentPolicyRelease(body.data.versionIds)) {
    res.status(409).json({ error: "The policy release changed. Reload and review the current policies." }); return;
  }

  try {
    const email = await verifiedEmail(clerkUserId);
    const result = await db.transaction(async (tx) => {
      const tokenHash = sha256(body.data.token);
      await tx.execute(sql`select id from invitations where token_hash = ${tokenHash} for update`);
      const [invitation] = await tx.select().from(invitationsTable).where(and(
        eq(invitationsTable.tokenHash, tokenHash),
        gt(invitationsTable.expiresAt, new Date()),
        isNull(invitationsTable.consumedAt),
      )).limit(1);
      if (!invitation || invitation.email !== email) return { error: "invalid" as const };
      const grantedRole = invitation.intakeSubmissionId ? "etm" as const : invitation.role;

      if (invitation.intakeSubmissionId) {
        const [intake] = await tx.select({ status: intakeSubmissionsTable.status })
          .from(intakeSubmissionsTable)
          .where(eq(intakeSubmissionsTable.id, invitation.intakeSubmissionId))
          .limit(1);
        if (intake?.status !== "approved") return { error: "invalid" as const };
      }

      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${email}, 0))`);
      let [portalUser] = await tx.select().from(portalUsersTable)
        .where(eq(portalUsersTable.clerkUserId, clerkUserId))
        .limit(1);
      if (!portalUser) {
        const [emailUser] = await tx.select().from(portalUsersTable)
          .where(eq(portalUsersTable.verifiedEmail, email))
          .limit(1);
        if (emailUser && emailUser.clerkUserId !== clerkUserId) return { error: "account_conflict" as const };
        portalUser = emailUser;
      }

      let created = false;
      if (portalUser) {
        [portalUser] = await tx.update(portalUsersTable).set({
          role: grantedRole,
          status: "active",
        }).where(eq(portalUsersTable.id, portalUser.id)).returning();
      } else {
        [portalUser] = await tx.insert(portalUsersTable).values({
          clerkUserId,
          verifiedEmail: email,
          role: grantedRole,
          status: "active",
        }).returning();
        await tx.insert(profilesTable).values({ userId: portalUser.id });
        created = true;
      }

      const [redeemed] = await tx.update(invitationsTable).set({
        consumedAt: new Date(),
        redeemedByUserId: portalUser.id,
      }).where(and(eq(invitationsTable.id, invitation.id), isNull(invitationsTable.consumedAt))).returning({ id: invitationsTable.id });
      if (!redeemed) return { error: "invalid" as const };

      await recordLegalPolicyAcceptance(tx, portalUser, body.data.versionIds, invitation.id);
      await tx.insert(auditEventsTable).values({
        actorUserId: portalUser.id,
        action: "invitation_redeemed",
        entityType: "invitation",
        entityId: invitation.id,
        metadata: {
          intakeSubmissionId: invitation.intakeSubmissionId,
          portalUserId: portalUser.id,
          grantedRole,
        },
      });
      return { portalUser, created };
    });

    if ("error" in result) {
      res.status(result.error === "account_conflict" ? 409 : 404).json({
        error: result.error === "account_conflict"
          ? "This verified email is already linked to another account"
          : "Invitation not found",
      });
      return;
    }
    if (result.created && process.env.NODE_ENV === "development") {
      await seedDevelopmentPortalWorkspace(result.portalUser.id);
    }
    res.json(RedeemInvitationResponse.parse({
      id: result.portalUser.id,
      role: result.portalUser.role,
      status: result.portalUser.status,
    }));
  } catch {
    res.status(503).json({ error: "Unable to verify and redeem the invitation" });
  }
});
function evidenceView(version: typeof signablePolicyVersionsTable.$inferSelect, policy: typeof signablePoliciesTable.$inferSelect, signature: typeof policySignaturesTable.$inferSelect, signerName: string) {
  return {
    policyVersionId: version.id, policyTitle: policy.title, version: version.version, fileName: version.fileName,
    contentSha256: version.contentSha256, consentText: signature.consentText, consentVersion: signature.consentVersion,
    signerName, signerEmail: signature.signerVerifiedEmail, signatureType: signature.signatureType,
    typedSignature: signature.typedSignature, signatureSha256: signature.signatureSha256, signedAt: signature.signedAt,
    policyDownloadUrl: `/api/storage/policies/${version.id}`,
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

function evidenceFileName(policy: typeof signablePoliciesTable.$inferSelect, version: number): string {
  const slug = policy.slug.replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "policy";
  return `${slug}-v${version}-signature-evidence.html`;
}

function evidenceCertificate(
  version: typeof signablePolicyVersionsTable.$inferSelect,
  policy: typeof signablePoliciesTable.$inferSelect,
  signature: typeof policySignaturesTable.$inferSelect,
  signerName: string,
): string {
  const signatureRepresentation = signature.signatureType === "typed"
    ? `<p class="signature">${escapeHtml(signature.typedSignature ?? "")}</p>`
    : `<p>A drawn signature was recorded in protected private storage. Its immutable reference is SHA-256 ${escapeHtml(signature.signatureSha256)}.</p>`;
  const value = (item: string) => escapeHtml(item);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Signature evidence — ${value(policy.title)} v${version.version}</title><style>body{font-family:Arial,sans-serif;color:#171717;line-height:1.5;margin:2rem;max-width:48rem}h1{font-size:1.5rem}h2{font-size:1.1rem;margin-top:2rem}dl{display:grid;grid-template-columns:max-content 1fr;gap:.5rem 1rem}dt{font-weight:700}.signature{font-family:cursive;font-size:1.5rem;border-bottom:1px solid #555;padding:.5rem 0}@media print{body{margin:.5in}}</style></head><body><h1>Electronic signature evidence certificate</h1><p>This certificate records an immutable policy acknowledgment. The original policy PDF is not modified.</p><h2>Policy record</h2><dl><dt>Policy</dt><dd>${value(policy.title)}</dd><dt>Version</dt><dd>${version.version}</dd><dt>Original PDF</dt><dd>${value(version.fileName)}</dd><dt>Document SHA-256</dt><dd>${value(version.contentSha256)}</dd><dt>Consent version</dt><dd>${value(signature.consentVersion)}</dd><dt>Consent text</dt><dd>${value(signature.consentText)}</dd></dl><h2>Signer record</h2><dl><dt>Signer</dt><dd>${value(signerName)}</dd><dt>Verified email</dt><dd>${value(signature.signerVerifiedEmail)}</dd><dt>Signed (UTC)</dt><dd>${signature.signedAt.toISOString()}</dd><dt>Signature type</dt><dd>${value(signature.signatureType)}</dd><dt>Signature SHA-256</dt><dd>${value(signature.signatureSha256)}</dd></dl><h2>Signature representation</h2>${signatureRepresentation}<p>This deterministic certificate is derived from the durable PostgreSQL signature record and the immutable policy version.</p></body></html>`;
}

function sendEvidenceCertificate(
  res: Response,
  policy: typeof signablePoliciesTable.$inferSelect,
  version: typeof signablePolicyVersionsTable.$inferSelect,
  signature: typeof policySignaturesTable.$inferSelect,
  signerName: string,
): void {
  const fileName = evidenceFileName(policy, version.version);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.send(evidenceCertificate(version, policy, signature, signerName));
}

const policySignLimit = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false, keyGenerator: (req: AuthedRequest) => req.portalUser!.id });
router.get("/portal/policies", requirePortalUser, async (req: AuthedRequest, res): Promise<void> => {
  const rows = await db.select({ version: signablePolicyVersionsTable, policy: signablePoliciesTable, signature: policySignaturesTable })
    .from(signablePolicyVersionsTable).innerJoin(signablePoliciesTable, eq(signablePoliciesTable.id, signablePolicyVersionsTable.policyId))
    .leftJoin(policySignaturesTable, and(eq(policySignaturesTable.policyVersionId, signablePolicyVersionsTable.id), eq(policySignaturesTable.signerUserId, req.portalUser!.id)))
    .where(and(eq(signablePoliciesTable.active, true), assignedPolicy(sql`${signablePolicyVersionsTable.id}`, req.portalUser!.id))).orderBy(desc(signablePolicyVersionsTable.publishedAt));
  const name = req.portalUser!.verifiedEmail;
  res.json(GetPortalPoliciesResponse.parse(rows.map(({ version, policy, signature }) => ({
    id: version.id, policyId: policy.id, slug: policy.slug, title: policy.title, version: version.version, fileName: version.fileName,
    contentSha256: version.contentSha256, consentText: version.consentText, consentVersion: version.consentVersion,
    publishedAt: version.publishedAt, downloadUrl: `/api/storage/policies/${version.id}`, signed: Boolean(signature),
    evidence: signature ? evidenceView(version, policy, signature, name) : null,
  }))));
});
router.post("/portal/policies/:versionId/sign", requirePortalUser, policySignLimit, async (req: AuthedRequest, res): Promise<void> => {
  const params = SignPortalPolicyParams.safeParse(req.params), body = SignPortalPolicyBody.safeParse(req.body);
  if (!params.success || !body.success || (body.data.signatureType === "typed") !== Boolean(body.data.typedSignature) || (body.data.signatureType === "drawn") !== Boolean(body.data.drawnSignature)) {
    res.status(400).json({ error: "Invalid signature or consent" }); return;
  }
  const [row] = await db.select({ version: signablePolicyVersionsTable, policy: signablePoliciesTable })
    .from(signablePolicyVersionsTable).innerJoin(signablePoliciesTable, eq(signablePoliciesTable.id, signablePolicyVersionsTable.policyId))
    .where(and(eq(signablePolicyVersionsTable.id, params.data.versionId), eq(signablePoliciesTable.active, true), assignedPolicy(sql`${signablePolicyVersionsTable.id}`, req.portalUser!.id))).limit(1);
  if (!row) { res.status(404).json({ error: "Policy not found" }); return; }
  const typed = body.data.typedSignature?.trim();
  const drawn = body.data.drawnSignature;
  if (typed && (/[\u0000-\u001f\u007f]/.test(typed) || typed.length > 240)) { res.status(400).json({ error: "Invalid typed signature" }); return; }
  if (drawn && (!drawn.startsWith("<svg") || /<script|<foreignObject|https?:|data:/i.test(drawn))) { res.status(400).json({ error: "Invalid drawn signature" }); return; }
  const signatureHash = sha256(typed ?? drawn!);
  let signaturePath: string | null = null;
  if (drawn) {
    signaturePath = `/objects/policy-signatures/${randomUUID()}`;
    try { await objects.uploadPrivateFileOnce(signaturePath, Buffer.from(drawn, "utf8"), "image/svg+xml"); }
    catch { res.status(503).json({ error: "Signature storage is unavailable" }); return; }
  }
  try {
    const signature = await db.transaction(async tx => {
      // Serialize signing with assignment replacement, including first assignment.
      await tx.select({ id: signablePolicyVersionsTable.id }).from(signablePolicyVersionsTable).where(eq(signablePolicyVersionsTable.id, row.version.id)).for("update");
      const [allowed] = await tx.select({ id: signablePolicyVersionsTable.id }).from(signablePolicyVersionsTable)
        .where(and(eq(signablePolicyVersionsTable.id, row.version.id), assignedPolicy(sql`${signablePolicyVersionsTable.id}`, req.portalUser!.id)));
      if (!allowed) return null;
      const [created] = await tx.insert(policySignaturesTable).values({
      policyVersionId: row.version.id, signerUserId: req.portalUser!.id, signerVerifiedEmail: req.portalUser!.verifiedEmail,
      signatureType: body.data.signatureType, typedSignature: typed ?? null, signatureObjectPath: signaturePath,
      signatureSha256: signatureHash, consentText: row.version.consentText, consentVersion: row.version.consentVersion,
      }).onConflictDoNothing().returning();
      return created;
    });
    if (signature === null) {
      if (signaturePath) await objects.deletePrivateFile(signaturePath);
      res.status(404).json({ error: "Policy not found" }); return;
    }
    const persisted = signature ?? (await db.select().from(policySignaturesTable).where(and(eq(policySignaturesTable.policyVersionId, row.version.id), eq(policySignaturesTable.signerUserId, req.portalUser!.id))).limit(1))[0];
    if (!persisted) throw new Error("signature persistence failed");
    if (!signature && signaturePath) await objects.deletePrivateFile(signaturePath);
    await audit(req.portalUser!.id, signature ? "policy_signed" : "policy_signature_replayed", "policy_version", row.version.id, { signatureType: persisted.signatureType, consentVersion: persisted.consentVersion });
    res.status(signature ? 201 : 200).json(SignPortalPolicyResponse.parse(evidenceView(row.version, row.policy, persisted, req.portalUser!.verifiedEmail)));
  } catch {
    if (signaturePath) await objects.deletePrivateFile(signaturePath).catch(() => undefined);
    res.status(503).json({ error: "Unable to record signature" });
  }
});
router.get("/portal/policy-evidence/:versionId", requirePortalUser, async (req: AuthedRequest, res): Promise<void> => {
  const params = GetPortalPolicyEvidenceParams.safeParse(req.params); if (!params.success) { res.status(404).json({ error: "Evidence not found" }); return; }
  const [row] = await db.select({ version: signablePolicyVersionsTable, policy: signablePoliciesTable, signature: policySignaturesTable })
    .from(policySignaturesTable).innerJoin(signablePolicyVersionsTable, eq(signablePolicyVersionsTable.id, policySignaturesTable.policyVersionId))
    .innerJoin(signablePoliciesTable, eq(signablePoliciesTable.id, signablePolicyVersionsTable.policyId))
    .where(and(eq(policySignaturesTable.policyVersionId, params.data.versionId), eq(policySignaturesTable.signerUserId, req.portalUser!.id))).limit(1);
  if (!row) { res.status(404).json({ error: "Evidence not found" }); return; }
  res.json(GetPortalPolicyEvidenceResponse.parse(evidenceView(row.version, row.policy, row.signature, req.portalUser!.verifiedEmail)));
});
router.get("/portal/policy-evidence/:versionId/download", requirePortalUser, async (req: AuthedRequest, res): Promise<void> => {
  const params = DownloadPortalPolicyEvidenceParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Evidence not found" }); return; }
  const [row] = await db.select({ version: signablePolicyVersionsTable, policy: signablePoliciesTable, signature: policySignaturesTable })
    .from(policySignaturesTable).innerJoin(signablePolicyVersionsTable, eq(signablePolicyVersionsTable.id, policySignaturesTable.policyVersionId))
    .innerJoin(signablePoliciesTable, eq(signablePoliciesTable.id, signablePolicyVersionsTable.policyId))
    .where(and(eq(policySignaturesTable.policyVersionId, params.data.versionId), eq(policySignaturesTable.signerUserId, req.portalUser!.id))).limit(1);
  if (!row) { res.status(404).json({ error: "Evidence not found" }); return; }
  await audit(req.portalUser!.id, "policy_evidence_downloaded", "policy_signature", row.signature.id);
  sendEvidenceCertificate(res, row.policy, row.version, row.signature, req.portalUser!.verifiedEmail);
});
router.get("/admin/policies", requirePortalUser, requireAdmin, async (_req, res): Promise<void> => {
  const rows = await db.select({ version: signablePolicyVersionsTable, policy: signablePoliciesTable, publisher: portalUsersTable.verifiedEmail, signatureCount: count(policySignaturesTable.id) })
    .from(signablePolicyVersionsTable).innerJoin(signablePoliciesTable, eq(signablePoliciesTable.id, signablePolicyVersionsTable.policyId)).innerJoin(portalUsersTable, eq(portalUsersTable.id, signablePolicyVersionsTable.publishedByUserId))
    .leftJoin(policySignaturesTable, eq(policySignaturesTable.policyVersionId, signablePolicyVersionsTable.id)).groupBy(signablePolicyVersionsTable.id, signablePoliciesTable.id, portalUsersTable.verifiedEmail).orderBy(desc(signablePolicyVersionsTable.publishedAt));
  res.json(GetAdminPoliciesResponse.parse(rows.map(({ version, policy, publisher, signatureCount }) => ({ id: version.id, policyId: policy.id, slug: policy.slug, title: policy.title, version: version.version, fileName: version.fileName, contentSha256: version.contentSha256, consentText: version.consentText, consentVersion: version.consentVersion, publishedAt: version.publishedAt, downloadUrl: `/api/storage/policies/${version.id}`, signed: false, evidence: null, publishedByEmail: publisher, signatureCount: Number(signatureCount) }))));
});
router.get("/admin/policy-versions/:versionId/signatures", requirePortalUser, requireAdmin, async (req: AuthedRequest, res): Promise<void> => {
  const params = GetAdminPolicySignaturesParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Policy version not found" }); return; }
  const [version] = await db.select({ id: signablePolicyVersionsTable.id })
    .from(signablePolicyVersionsTable)
    .where(eq(signablePolicyVersionsTable.id, params.data.versionId))
    .limit(1);
  if (!version) { res.status(404).json({ error: "Policy version not found" }); return; }
  const signatures = await db.select({ signature: policySignaturesTable, profile: profilesTable, version: signablePolicyVersionsTable })
    .from(policySignaturesTable)
    .innerJoin(signablePolicyVersionsTable, eq(signablePolicyVersionsTable.id, policySignaturesTable.policyVersionId))
    .leftJoin(profilesTable, eq(profilesTable.userId, policySignaturesTable.signerUserId))
    .where(eq(policySignaturesTable.policyVersionId, params.data.versionId))
    .orderBy(desc(policySignaturesTable.signedAt))
    .limit(500);
  res.json(GetAdminPolicySignaturesResponse.parse(signatures.map(({ signature, profile, version }) => ({
    id: signature.id,
    signerName: profile?.displayName?.trim() || signature.signerVerifiedEmail,
    signerEmail: signature.signerVerifiedEmail,
    signatureType: signature.signatureType,
    contentSha256: version.contentSha256,
    signatureSha256: signature.signatureSha256,
    signedAt: signature.signedAt,
    consentVersion: signature.consentVersion,
    policyDownloadUrl: `/api/storage/policies/${params.data.versionId}/download`,
    evidenceDownloadUrl: `/api/admin/policy-signatures/${signature.id}/evidence`,
  }))));
});
router.get("/admin/policy-signatures/:signatureId/evidence", requirePortalUser, requireAdmin, async (req: AuthedRequest, res): Promise<void> => {
  const params = DownloadAdminPolicySignatureEvidenceParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Evidence not found" }); return; }
  const [row] = await db.select({ signature: policySignaturesTable, version: signablePolicyVersionsTable, policy: signablePoliciesTable, profile: profilesTable })
    .from(policySignaturesTable)
    .innerJoin(signablePolicyVersionsTable, eq(signablePolicyVersionsTable.id, policySignaturesTable.policyVersionId))
    .innerJoin(signablePoliciesTable, eq(signablePoliciesTable.id, signablePolicyVersionsTable.policyId))
    .leftJoin(profilesTable, eq(profilesTable.userId, policySignaturesTable.signerUserId))
    .where(eq(policySignaturesTable.id, params.data.signatureId)).limit(1);
  if (!row) { res.status(404).json({ error: "Evidence not found" }); return; }
  await audit(req.portalUser!.id, "policy_evidence_reviewed", "policy_signature", row.signature.id);
  sendEvidenceCertificate(res, row.policy, row.version, row.signature, row.profile?.displayName?.trim() || row.signature.signerVerifiedEmail);
});
router.get("/admin/policy-assignment-options", requirePortalUser, requireAdmin, async (_req, res): Promise<void> => {
  const [members, cohorts] = await Promise.all([
    db.select({ id: portalUsersTable.id, label: portalUsersTable.verifiedEmail }).from(portalUsersTable).where(eq(portalUsersTable.status, "active")).orderBy(portalUsersTable.verifiedEmail),
    db.select({ id: courseCohortsTable.id, label: courseCohortsTable.title }).from(courseCohortsTable).orderBy(courseCohortsTable.title),
  ]);
  res.json(GetPolicyAssignmentOptionsResponse.parse({ members, cohorts }));
});
router.get("/admin/policy-versions/:versionId/assignment", requirePortalUser, requireAdmin, async (req, res): Promise<void> => {
  const params = GetAdminPolicyAssignmentParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid policy version" }); return; }
  const [version] = await db.select({ id: signablePolicyVersionsTable.id }).from(signablePolicyVersionsTable).where(eq(signablePolicyVersionsTable.id, params.data.versionId));
  if (!version) { res.status(404).json({ error: "Policy not found" }); return; }
  res.json(GetAdminPolicyAssignmentResponse.parse(await readPolicyAssignment(version.id)));
});
router.put("/admin/policy-versions/:versionId/assignment", requirePortalUser, requireAdmin, async (req: AuthedRequest, res): Promise<void> => {
  const params = SetAdminPolicyAssignmentParams.safeParse(req.params), body = SetAdminPolicyAssignmentBody.safeParse(req.body);
  if (!params.success || !body.success || !await validatePolicyAssignment(body.data)) { res.status(400).json({ error: "Choose a valid cohort or active members" }); return; }
  const found = await db.transaction(tx => replacePolicyAssignment(tx, params.data.versionId, body.data, req.portalUser!.id));
  if (!found) { res.status(404).json({ error: "Policy not found" }); return; }
  res.json(SetAdminPolicyAssignmentResponse.parse(body.data));
});
router.post("/admin/policies", requirePortalUser, requireAdmin, async (req: AuthedRequest, res): Promise<void> => {
  const body = PublishAdminPolicyBody.safeParse(req.body); if (!body.success) { res.status(400).json({ error: "Invalid policy publication" }); return; }
  const data = { ...body.data, title: body.data.title.trim(), consentText: body.data.consentText.trim(), consentVersion: body.data.consentVersion.trim() };
  const assignment = data.assignment ?? allMembers;
  if (!await validatePolicyAssignment(assignment)) { res.status(400).json({ error: "Invalid policy assignment" }); return; }
  try {
    const result = await db.transaction(async (tx) => {
      const [grant] = await tx.select().from(documentUploadGrantsTable).where(and(eq(documentUploadGrantsTable.id, data.uploadId), eq(documentUploadGrantsTable.ownerUserId, req.portalUser!.id), eq(documentUploadGrantsTable.status, "uploaded"))).limit(1);
      if (!grant || grant.contentType !== "application/pdf" || grant.fileName !== data.fileName || Number(grant.sizeBytes) !== data.sizeBytes || !grant.contentSha256 || grant.validationCode !== "type_signature_verified") return null;
      const [reserved] = await tx.update(documentUploadGrantsTable).set({ status: "finalized", finalizedAt: new Date() }).where(and(eq(documentUploadGrantsTable.id, grant.id), eq(documentUploadGrantsTable.status, "uploaded"))).returning();
      if (!reserved) return null;
      let [policy] = await tx.select().from(signablePoliciesTable).where(eq(signablePoliciesTable.slug, data.slug)).limit(1);
      if (!policy) [policy] = await tx.insert(signablePoliciesTable).values({ slug: data.slug, title: data.title }).returning();
      const [{ maxVersion }] = await tx.select({ maxVersion: sql<number>`coalesce(max(${signablePolicyVersionsTable.version}), 0)` }).from(signablePolicyVersionsTable).where(eq(signablePolicyVersionsTable.policyId, policy.id));
      return { grant, policy, version: Number(maxVersion) + 1, path: `/objects/policies/${randomUUID()}` };
    });
    if (!result) { res.status(409).json({ error: "Policy upload is incomplete or already published" }); return; }
    await objects.copyPrivateFileOnce(result.grant.objectPath, result.path);
    const version = await db.transaction(async tx => {
      const [created] = await tx.insert(signablePolicyVersionsTable).values({ policyId: result.policy.id, version: result.version, fileName: result.grant.fileName, objectPath: result.path, contentSha256: result.grant.contentSha256!, sizeBytes: result.grant.sizeBytes, consentText: data.consentText, consentVersion: data.consentVersion, publishedByUserId: req.portalUser!.id }).returning();
      await writePolicyAssignment(tx, created.id, assignment);
      await tx.insert(auditEventsTable).values({ actorUserId: req.portalUser!.id, action: "policy_assignment_created", entityType: "policy_version", entityId: created.id, metadata: { assignment } });
      return created;
    });
    await audit(req.portalUser!.id, "policy_published", "policy_version", version.id, { policyId: result.policy.id, version: version.version, contentSha256: version.contentSha256, consentVersion: version.consentVersion });
    res.status(201).json(PublishAdminPolicyResponse.parse({ id: version.id, policyId: result.policy.id, slug: result.policy.slug, title: result.policy.title, version: version.version, fileName: version.fileName, contentSha256: version.contentSha256, consentText: version.consentText, consentVersion: version.consentVersion, publishedAt: version.publishedAt, downloadUrl: `/api/storage/policies/${version.id}`, signed: false, evidence: null, publishedByEmail: req.portalUser!.verifiedEmail, signatureCount: 0 }));
  } catch { res.status(503).json({ error: "Unable to publish policy" }); }
});
export { requireAdmin, requirePortalUser };
export default router;