import { createHash } from "crypto";
import { ReplitConnectors } from "@replit/connectors-sdk";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import {
  auditEventsTable,
  db,
  intakeSubmissionsTable,
  integrationAdaptersTable,
} from "@workspace/db";
import { logger } from "./logger";
import {
  canonicalGoogleIntakeSubmissionId,
  googleIntakeSubmissionTimestamp,
  intakeFormTypes,
  normalizeGoogleIntakePayload,
  normalizeGoogleIntakeTimestamp,
  shouldAutoInviteGoogleIntake,
  type IntakeFormType,
} from "./intakeAdapters";
import {
  createAndDeliverInvitation,
  retryDueAutomaticInvitationDeliveries,
} from "./portalInvitation";

const DEFAULT_POLL_INTERVAL_MS = 60_000;
const PAGE_SIZE = 1_000;

type PollerConfig = {
  spreadsheetId: string;
  sheetName: string;
  formType: IntakeFormType;
  pollIntervalMs: number;
  autoInvite: boolean;
  autoInviteStartRow: number | null;
  autoInviteAfter: string | null;
};

function readConfig(): PollerConfig | null {
  const spreadsheetId = process.env.GOOGLE_INTAKE_SPREADSHEET_ID?.trim();
  const sheetName = process.env.GOOGLE_INTAKE_SHEET_NAME?.trim();
  const formType = process.env.GOOGLE_INTAKE_FORM_TYPE?.trim();
  if (!spreadsheetId || !sheetName || !formType) return null;
  if (!intakeFormTypes.includes(formType as IntakeFormType)) {
    logger.error({ formType }, "Google intake poller has an invalid form type");
    return null;
  }
  const configuredInterval = Number(process.env.GOOGLE_INTAKE_POLL_INTERVAL_MS);
  const automaticInvitationsRequested = shouldAutoInviteGoogleIntake(formType as IntakeFormType, "sheet");
  const configuredStartRow = Number(process.env.GOOGLE_INTAKE_AUTO_INVITE_START_ROW);
  const autoInviteStartRow = Number.isInteger(configuredStartRow) && configuredStartRow >= 2
    ? configuredStartRow
    : null;
  let autoInviteAfter: string | null = null;
  try {
    const configuredBoundary = process.env.GOOGLE_INTAKE_AUTO_INVITE_AFTER?.trim();
    if (configuredBoundary) autoInviteAfter = normalizeGoogleIntakeTimestamp(configuredBoundary);
  } catch {
    logger.error("Google automatic invitations have an invalid activation timestamp");
  }
  if (automaticInvitationsRequested && (autoInviteStartRow === null || autoInviteAfter === null)) {
    logger.error("Google automatic invitations are disabled because their activation boundary is not fully configured");
  }
  return {
    spreadsheetId,
    sheetName,
    formType: formType as IntakeFormType,
    pollIntervalMs: Number.isFinite(configuredInterval) && configuredInterval >= 30_000
      ? configuredInterval
      : DEFAULT_POLL_INTERVAL_MS,
    autoInvite: automaticInvitationsRequested && autoInviteStartRow !== null && autoInviteAfter !== null,
    autoInviteStartRow,
    autoInviteAfter,
  };
}

function escapedA1SheetName(sheetName: string): string {
  return `'${sheetName.replace(/'/g, "''")}'`;
}

async function setAdapterState(
  status: "disconnected" | "configurable",
  metadata: Record<string, unknown>,
): Promise<void> {
  await db.insert(integrationAdaptersTable).values({
    provider: "google_intake",
    status,
    metadata,
  }).onConflictDoUpdate({
    target: integrationAdaptersTable.provider,
    set: { status, metadata, updatedAt: new Date() },
  });
}

async function pollGoogleSheet(config: PollerConfig): Promise<void> {
  const connectors = new ReplitConnectors();
  const headerRange = `${escapedA1SheetName(config.sheetName)}!A1:ZZ1`;
  const headerResponse = await connectors.proxy(
    "google-sheet",
    `/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}/values/${encodeURIComponent(headerRange)}`,
    { method: "GET" },
  );
  if (!headerResponse.ok) throw new Error(`Google Sheets rejected the intake poll with status ${headerResponse.status}`);
  const headerBody = await headerResponse.json() as { values?: unknown[][] };
  const headers = (headerBody.values?.[0] ?? []).map((value) => String(value ?? "").trim());
  if (headers.length === 0) throw new Error("The Google intake sheet has no header row");

  let imported = 0;
  let skipped = 0;
  let invitationsSent = 0;
  let invitationsFailed = 0;
  for (let startRow = 2; ; startRow += PAGE_SIZE) {
    const endRow = startRow + PAGE_SIZE - 1;
    const range = `${escapedA1SheetName(config.sheetName)}!A${startRow}:ZZ${endRow}`;
    const response = await connectors.proxy(
      "google-sheet",
      `/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}/values/${encodeURIComponent(range)}`,
      { method: "GET" },
    );
    if (!response.ok) throw new Error(`Google Sheets rejected the intake poll with status ${response.status}`);
    const body = await response.json() as { values?: unknown[][] };
    const rows = Array.isArray(body.values) ? body.values : [];
    for (const [rowOffset, row] of rows.entries()) {
      if (row.every((value) => String(value ?? "").trim() === "")) continue;
      const absoluteRowNumber = startRow + rowOffset;
      const answers = Object.fromEntries(
        headers
          .map((header, columnIndex) => [header, row[columnIndex] ?? ""] as const)
          .filter(([header]) => header.length > 0),
      );
      try {
        const firstPass = normalizeGoogleIntakePayload({
          formType: config.formType,
          submissionId: "pending",
          answers,
        });
        const timestampKey = Object.keys(firstPass.data).find((key) => key.includes("timestamp"));
        const timestamp = timestampKey ? String(firstPass.data[timestampKey] ?? "").trim() : "";
        if (!timestamp) throw new Error("A response timestamp is required");
        const submissionTimestamp = googleIntakeSubmissionTimestamp(firstPass);
        const legacyHash = createHash("sha256")
          .update(`${config.spreadsheetId}\0${config.sheetName}\0${timestamp}\0${firstPass.applicantEmail}`)
          .digest("hex");
        const stableHash = createHash("sha256")
          .update(`${config.spreadsheetId}\0${config.sheetName}\0${timestamp}\0${firstPass.applicantEmail}\0${JSON.stringify(firstPass.data)}`)
          .digest("hex");
        const normalized = {
          ...firstPass,
          externalSubmissionId: canonicalGoogleIntakeSubmissionId(firstPass),
        };
        const priorExternalIds = [
          normalized.externalSubmissionId,
          `google-sheet:${legacyHash}`,
          `google-sheet:${stableHash}`,
        ];
        const [existingRecord] = await db.select({
          id: intakeSubmissionsTable.id,
        }).from(intakeSubmissionsTable).where(and(
          eq(intakeSubmissionsTable.formType, normalized.formType),
          or(
            inArray(intakeSubmissionsTable.externalSubmissionId, priorExternalIds),
            and(
              eq(intakeSubmissionsTable.applicantEmail, normalized.applicantEmail),
              sql`${intakeSubmissionsTable.data}->>'timestamp' = ${timestamp}`,
            ),
          ),
        )).limit(1);
        if (existingRecord) {
          await db.update(intakeSubmissionsTable).set({
            externalSubmissionId: normalized.externalSubmissionId,
            applicantEmail: normalized.applicantEmail,
            data: normalized.data,
          }).where(eq(intakeSubmissionsTable.id, existingRecord.id));
          continue;
        }
        const autoInviteThisRow = config.autoInvite
          && absoluteRowNumber >= (config.autoInviteStartRow ?? Number.POSITIVE_INFINITY)
          && submissionTimestamp >= (config.autoInviteAfter ?? "\uffff");
        const [created] = await db.insert(intakeSubmissionsTable).values({
          applicantEmail: normalized.applicantEmail,
          formType: normalized.formType,
          externalSubmissionId: normalized.externalSubmissionId,
          status: autoInviteThisRow ? "approved" : "submitted",
          data: normalized.data,
        }).onConflictDoNothing({
          target: [
            intakeSubmissionsTable.formType,
            intakeSubmissionsTable.externalSubmissionId,
          ],
        }).returning({ id: intakeSubmissionsTable.id });
        if (!created) continue;
        imported += 1;
        await db.insert(auditEventsTable).values({
          actorUserId: null,
          action: "intake_received",
          entityType: "intake_submission",
          entityId: created.id,
          metadata: {
            provider: "google_sheets",
            formType: normalized.formType,
            automaticallyApproved: autoInviteThisRow,
            sourceRowNumber: absoluteRowNumber,
          },
        });
        if (autoInviteThisRow) {
          const result = await createAndDeliverInvitation({
            actorUserId: null,
            email: normalized.applicantEmail,
            role: "etm",
            expiresInHours: 168,
            intakeSubmissionId: created.id,
          });
          if (result.delivery.status === "sent") invitationsSent += 1;
          else invitationsFailed += 1;
        }
      } catch {
        skipped += 1;
      }
    }
    if (rows.length < PAGE_SIZE) break;
  }

  const retries = config.autoInvite
    ? await retryDueAutomaticInvitationDeliveries(config.formType)
    : { attempted: 0, sent: 0, failed: 0 };
  await setAdapterState("configurable", {
    provider: "google_sheets",
    formType: config.formType,
    connected: true,
    lastPolledAt: new Date().toISOString(),
    imported,
    skipped,
    automaticInvitations: config.autoInvite,
    automaticInvitationStartRow: config.autoInviteStartRow,
    automaticInvitationAfter: config.autoInviteAfter,
    invitationsSent,
    invitationsFailed,
    retryAttempts: retries.attempted,
    retrySent: retries.sent,
    retryFailed: retries.failed,
  });
  logger.info({
    imported,
    skipped,
    formType: config.formType,
    automaticInvitations: config.autoInvite,
    automaticInvitationStartRow: config.autoInviteStartRow,
    automaticInvitationAfter: config.autoInviteAfter,
    invitationsSent,
    invitationsFailed,
    retryAttempts: retries.attempted,
    retrySent: retries.sent,
    retryFailed: retries.failed,
  }, "Google intake poll completed");
}

export function startGoogleSheetsIntakePoller(): void {
  const config = readConfig();
  if (!config) {
    logger.info("Google intake poller is disabled because its source is not configured");
    return;
  }

  const run = async () => {
    try {
      await pollGoogleSheet(config);
    } catch {
      await setAdapterState("disconnected", {
        provider: "google_sheets",
        formType: config.formType,
        connected: false,
        lastFailureAt: new Date().toISOString(),
      }).catch(() => undefined);
      logger.error({ formType: config.formType }, "Google intake poll failed");
    }
  };

  void run();
  const timer = setInterval(() => void run(), config.pollIntervalMs);
  timer.unref();
}