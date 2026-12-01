import { and, eq, isNull, sql } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import { db } from "./index";
import {
  assignmentsTable,
  auditEventsTable,
  avatarAgentsTable,
  avatarAssetsTable,
  complianceRecordsTable,
  integrationAdaptersTable,
  portalAnnouncementsTable,
  portalMeetingsTable,
  portalOpportunitiesTable,
  portalUsersTable,
  profilesTable,
  trainingCoursesTable,
} from "./schema";

export const avatarRoster = [
  ["AALIYAH.MARCUS.CELA", "Legal Affairs", 7], ["ADEAZE.CAAMO", "Acupuncture & Alternative Medicine", 6],
  ["ADELE.IMANI.ESA", "Executive Strategy Advisor", 6], ["ANGELLA.NAOMI.CHRO", "Human Resources", 6],
  ["ARYONNA.JELANI.CIO", "Information Office", 5], ["BABATUNDE.COO", "Operations", 7],
  ["CHEANA.YAA.CSuO", "Spiritual Health & Sustainability", 6], ["DORCAS.AKILI.CYFO", "Yoga & Fitness", 5],
  ["FAITH.OLUFEMI.CFO", "Finance", 6], ["IMANI.KIKI.CCEO", "Community Engagement", 7],
  ["JAMILA.EKON.CHITO", "Holistic & Integrative Therapies", 6],
] as const;

type AvatarAssetManifestItem = {
  identity: string;
  fileName: string;
  mediaType: string;
  objectPath: string;
  sizeBytes: string;
  checksumSha256: string;
  assetKey: string;
};

function isAvatarAssetManifestItem(value: unknown): value is AvatarAssetManifestItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.identity === "string"
    && typeof item.fileName === "string"
    && (item.mediaType === "video/mp4" || item.mediaType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    && typeof item.objectPath === "string"
    && /^\/objects\/uploads\/[a-f0-9]{64}$/.test(item.objectPath)
    && typeof item.sizeBytes === "string"
    && /^[1-9][0-9]*$/.test(item.sizeBytes)
    && typeof item.checksumSha256 === "string"
    && /^[a-f0-9]{64}$/.test(item.checksumSha256)
    && typeof item.assetKey === "string"
    && /^(?:action_package|blueprint|orientation):[a-z-]+$/.test(item.assetKey)
    && item.objectPath.endsWith(item.checksumSha256);
}

/** Reconciles non-sensitive catalog/reference records in every environment. */
export async function reconcileReferenceData(avatarManifestPath: string): Promise<void> {
  const agentIds = new Map<string, string>();
  for (const [identity, title, managedAssetCount] of avatarRoster) {
    const existing = await db.select().from(avatarAgentsTable).where(eq(avatarAgentsTable.identity, identity));
    const sourceMetadata = {
      ...existing[0]?.sourceMetadata,
      sourceFilename: "A_1787860066112.zip",
      folder: identity,
      managedAssetCount,
      packageVersionPolicy: "logical-slot-and-variant keyed; unchanged checksums reused; changed content increments version and supersedes prior active asset",
    };
    if (existing[0]) {
      await db.update(avatarAgentsTable).set({ title, sourceMetadata }).where(eq(avatarAgentsTable.id, existing[0].id));
      agentIds.set(identity, existing[0].id);
    } else {
      const [created] = await db.insert(avatarAgentsTable).values({ identity, title, sourceMetadata }).returning({ id: avatarAgentsTable.id });
      if (!created) throw new Error(`Could not create Avatar reference record for ${identity}`);
      agentIds.set(identity, created.id);
    }
  }

  const parsed: unknown = JSON.parse(await readFile(avatarManifestPath, "utf8"));
  if (!Array.isArray(parsed) || parsed.length !== 48 || !parsed.every(isAvatarAssetManifestItem)) {
    throw new Error("Bundled Avatar asset manifest is invalid");
  }
  if (new Set(parsed.map((asset) => asset.identity)).size !== avatarRoster.length) {
    throw new Error("Bundled Avatar asset manifest has an incomplete roster");
  }
  for (const asset of parsed) {
    const avatarAgentId = agentIds.get(asset.identity);
    if (!avatarAgentId) throw new Error(`Bundled Avatar asset references an unknown identity: ${asset.identity}`);
    const [activeSlot] = await db.select({ id: avatarAssetsTable.id }).from(avatarAssetsTable).where(and(
      eq(avatarAssetsTable.avatarAgentId, avatarAgentId),
      eq(avatarAssetsTable.assetKey, asset.assetKey),
      eq(avatarAssetsTable.status, "active"),
    )).limit(1);
    if (activeSlot) continue;
    await db.insert(avatarAssetsTable).values({
      avatarAgentId,
      fileName: asset.fileName,
      mediaType: asset.mediaType,
      objectPath: asset.objectPath,
      sizeBytes: asset.sizeBytes,
      checksumSha256: asset.checksumSha256,
      assetKey: asset.assetKey,
      version: 1,
      status: "active",
      metadata: {
        category: asset.mediaType === "video/mp4" ? "video" : "document",
        managed: true,
      },
    }).onConflictDoUpdate({
      target: avatarAssetsTable.objectPath,
      set: {
        avatarAgentId,
        fileName: asset.fileName,
        mediaType: asset.mediaType,
        sizeBytes: asset.sizeBytes,
        checksumSha256: asset.checksumSha256,
        assetKey: asset.assetKey,
        status: "active",
        supersededAt: null,
        metadata: {
          category: asset.mediaType === "video/mp4" ? "video" : "document",
          managed: true,
        },
      },
    });
  }
  await db.update(avatarAssetsTable).set({
    status: "superseded",
    supersededAt: new Date(),
  }).where(and(
    isNull(avatarAssetsTable.assetKey),
    sql`${avatarAssetsTable.metadata}->>'managed' = 'true'`,
  ));
  for (const provider of ["google_intake", "email", "current_lms", "moodle", "meetings", "messaging", "payroll", "positions"] as const) {
    await db.insert(integrationAdaptersTable).values({ provider, status: "disconnected", metadata: { configurable: true } }).onConflictDoNothing();
  }

  for (const course of [
    { slug: "portal-orientation", title: "Executive Portal Orientation", description: "Learn secure portal navigation, document handling, and support pathways.", category: "Orientation", durationMinutes: 20, required: true, sortOrder: 10 },
    { slug: "privacy-security", title: "Privacy and Information Security", description: "Review privacy expectations, secure data handling, and incident reporting.", category: "Compliance", durationMinutes: 35, required: true, sortOrder: 20 },
    { slug: "executive-governance", title: "Executive Governance Essentials", description: "Understand approval boundaries, audit evidence, and responsible decision making.", category: "Leadership", durationMinutes: 40, required: true, sortOrder: 30 },
    { slug: "department-operations", title: "Department Operations Center", description: "Use governed work items, evidence, and approval requests effectively.", category: "Operations", durationMinutes: 30, required: false, sortOrder: 40 },
  ] as const) {
    await db.insert(trainingCoursesTable).values(course).onConflictDoUpdate({
      target: trainingCoursesTable.slug,
      set: { ...course, active: true, updatedAt: new Date() },
    });
  }

  for (const announcement of [
    { slug: "native-workspace-launch", title: "Native executive workspace is available", body: "Training, briefings, announcements, opportunities, and pay resources now work directly inside the portal.", category: "Portal update", publishedAt: new Date("2026-09-01T14:00:00.000Z") },
    { slug: "document-review-reminder", title: "Use approved documents for executive work", body: "New uploads remain in quarantine until an administrator approves them. Only approved documents can be downloaded from the portal.", category: "Security", publishedAt: new Date("2026-08-31T14:00:00.000Z") },
    { slug: "approval-boundaries", title: "Human approval remains required for consequential actions", body: "Financial, regulated, external, access-change, deletion, and sensitive-record actions must be reviewed by an authorized person.", category: "Governance", publishedAt: new Date("2026-08-30T14:00:00.000Z") },
  ] as const) {
    await db.insert(portalAnnouncementsTable).values(announcement).onConflictDoUpdate({
      target: portalAnnouncementsTable.slug,
      set: { ...announcement, active: true, updatedAt: new Date() },
    });
  }

  for (const meeting of [
    { slug: "weekly-executive-briefing-2026-09-03", title: "Weekly Executive Briefing", description: "Cross-department priorities, risks, and decision points.", category: "Executive briefing", location: "HCHC Executive Portal", startsAt: new Date("2026-09-03T16:00:00.000Z"), endsAt: new Date("2026-09-03T16:45:00.000Z") },
    { slug: "operations-roundtable-2026-09-08", title: "Operations Roundtable", description: "Department operations updates, blockers, and governed work planning.", category: "Operations", location: "HCHC Executive Portal", startsAt: new Date("2026-09-08T17:00:00.000Z"), endsAt: new Date("2026-09-08T17:45:00.000Z") },
    { slug: "compliance-review-2026-09-10", title: "Compliance Review", description: "Open compliance items, evidence expectations, and upcoming deadlines.", category: "Compliance", location: "HCHC Executive Portal", startsAt: new Date("2026-09-10T16:00:00.000Z"), endsAt: new Date("2026-09-10T16:30:00.000Z") },
  ] as const) {
    await db.insert(portalMeetingsTable).values(meeting).onConflictDoUpdate({
      target: portalMeetingsTable.slug,
      set: { ...meeting, active: true, updatedAt: new Date() },
    });
  }

  for (const opportunity of [
    { slug: "department-operations-working-group", title: "Department Operations Working Group", description: "Help refine governed department workflows, evidence standards, and operating playbooks.", department: "Operations", location: "Remote", closesAt: new Date("2026-10-01T23:59:59.000Z") },
    { slug: "executive-training-review-panel", title: "Executive Training Review Panel", description: "Review native training content for clarity, relevance, and accessibility.", department: "Executive Office", location: "Remote", closesAt: new Date("2026-10-15T23:59:59.000Z") },
    { slug: "community-partnership-advisory", title: "Community Partnership Advisory", description: "Support evaluation of community engagement opportunities and partnership readiness.", department: "Community Engagement", location: "Hybrid", closesAt: new Date("2026-10-30T23:59:59.000Z") },
  ] as const) {
    await db.insert(portalOpportunitiesTable).values(opportunity).onConflictDoUpdate({
      target: portalOpportunitiesTable.slug,
      set: { ...opportunity, status: "open", updatedAt: new Date() },
    });
  }
}

/** Backward-compatible alias for local tooling. */
export const reconcileDevelopmentReferenceData = reconcileReferenceData;

/** Non-sensitive, development-only workspace data for the first local portal user. */
export async function seedDevelopmentPortalWorkspace(userId: string): Promise<void> {
  if (process.env.NODE_ENV !== "development") return;
  await db.update(profilesTable).set({ displayName: "Portal Administrator", preferredName: "Admin", title: "ETM Portal Administrator", department: "Operations", entity: "HCHC ETM", city: "Development", state: "Local", bio: "Development workspace account.", timezone: "America/New_York" }).where(eq(profilesTable.userId, userId));
  const existing = await db.select({ id: assignmentsTable.id }).from(assignmentsTable).where(eq(assignmentsTable.userId, userId)).limit(1);
  if (!existing[0]) {
    await db.insert(assignmentsTable).values([{ userId, title: "Review portal orientation", status: "assigned" }, { userId, title: "Complete workspace profile", status: "in_progress" }]);
    await db.insert(complianceRecordsTable).values([{ userId, requirement: "Portal orientation acknowledgement", status: "pending" }, { userId, requirement: "Professional profile review", status: "complete", completedAt: new Date() }]);
    await db.insert(auditEventsTable).values({ actorUserId: userId, action: "development_workspace_seeded", entityType: "portal_user", entityId: userId, metadata: { source: "development_seed" } });
  }
}