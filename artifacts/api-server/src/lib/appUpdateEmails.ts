import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { and, asc, count, eq, lt, or } from "drizzle-orm";
import { auditEventsTable, db, portalUsersTable, profilesTable, updateEmailBatchesTable, updateEmailDeliveriesTable, appUpdatesTable } from "@workspace/db";
import { logger } from "./logger";

const EMAIL_BATCH_LIMIT = 1_000;
const EMAIL_CONCURRENCY = 8;
const EMAIL_TIMEOUT_MS = 10_000;
const BATCH_STALE_AFTER_MS = 30 * 60_000;
const EMAIL_UNSUBSCRIBE_PATH = "/api/portal/update-emails/unsubscribe";

function emailTokenKey(): Buffer {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) throw new Error("Update email token signing is not configured");
  return createHash("sha256").update(secret).digest();
}

export function createUpdateEmailUnsubscribeToken(userId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", emailTokenKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(userId, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function readUpdateEmailUnsubscribeToken(token: string): string | null {
  if (token.length > 180 || token.length < 60) return null;
  const [version, ivPart, tagPart, ciphertextPart, ...extra] = token.split(".");
  if (version !== "v1" || !ivPart || !tagPart || !ciphertextPart || extra.length > 0) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", emailTokenKey(), Buffer.from(ivPart, "base64url"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    const userId = Buffer.concat([
      decipher.update(Buffer.from(ciphertextPart, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId) ? userId : null;
  } catch {
    return null;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

function updateEmailHtml(input: { firstName: string; title: string; summary: string; updateUrl: string; unsubscribeUrl: string }): string {
  return [
    `<p>Hello ${escapeHtml(input.firstName)},</p>`,
    "<p>We just updated your HCHC dashboard at hchcusa.app.</p>",
    `<p><strong>What changed:</strong> ${escapeHtml(input.summary)}</p>`,
    `<p><a href="${escapeHtml(input.updateUrl)}">See it here</a></p>`,
    "<p>Questions? Call 505-690-5766 or reply to this email.</p>",
    "<p>Wali A. Shakur, RN BSN CCPRI, CEO and Founder,<br>Holistic Community Health Care, Inc.</p>",
    `<p><a href="${escapeHtml(input.unsubscribeUrl)}">Unsubscribe from update emails</a>. Dashboard alerts will remain on.</p>`,
  ].join("");
}

async function sendUpdateEmail(input: {
  updateId: string;
  userId: string;
  email: string;
  firstName: string;
  title: string;
  summary: string;
  link: string | null;
}): Promise<{ providerMessageId: string | null }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) throw new Error("resend_key_not_configured");
  const safeTitle = input.title.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  const unsubscribeToken = createUpdateEmailUnsubscribeToken(input.userId);
  const unsubscribeUrl = `https://hchcusa.app${EMAIL_UNSUBSCRIBE_PATH}?token=${encodeURIComponent(unsubscribeToken)}`;
  const updateUrl = input.link ? `https://hchcusa.app${input.link}` : "https://hchcusa.app";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "Idempotency-Key": `app-update-${input.updateId}-${input.userId}`,
    },
    body: JSON.stringify({
      from: "HCHC <info@hchcusa.com>",
      to: [input.email],
      subject: `hchcusa.app update: ${safeTitle}`,
      html: updateEmailHtml({ firstName: input.firstName, title: safeTitle, summary: input.summary, updateUrl, unsubscribeUrl }),
      text: [
        `Hello ${input.firstName},`,
        "We just updated your HCHC dashboard at hchcusa.app.",
        `What changed: ${input.summary}`,
        `See it here: ${updateUrl}`,
        "Questions? Call 505-690-5766 or reply to this email.",
        "Wali A. Shakur, RN BSN CCPRI, CEO and Founder, Holistic Community Health Care, Inc.",
        `Unsubscribe from update emails: ${unsubscribeUrl}`,
        "Dashboard alerts will remain on.",
      ].join("\n\n"),
      headers: {
        "List-Unsubscribe": `<${unsubscribeUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    }),
  });
  let body: unknown;
  try { body = await response.json(); } catch { body = null; }
  if (!response.ok) throw new Error(`resend_http_${response.status}`);
  const providerMessageId = body && typeof body === "object" && "id" in body && typeof body.id === "string" ? body.id : null;
  return { providerMessageId };
}

async function processRecipient(input: {
  batchId: string;
  updateId: string;
  update: typeof appUpdatesTable.$inferSelect;
  row: {
    id: string;
    recipientUserId: string | null;
    email: string | null;
    emailEnabled: boolean | null;
    status: string | null;
    role: string | null;
    preferredName: string | null;
    displayName: string | null;
  };
}): Promise<void> {
  const { row, update } = input;
  if (!row.recipientUserId) {
    await db.update(updateEmailDeliveriesTable).set({ status: "skipped", failureCode: "recipient_unavailable" }).where(eq(updateEmailDeliveriesTable.id, row.id));
    return;
  }
  if (row.status !== "active" || row.role !== "etm" || row.emailEnabled !== true || !row.email) {
    await db.update(updateEmailDeliveriesTable).set({ status: "skipped", failureCode: "recipient_no_longer_eligible" }).where(eq(updateEmailDeliveriesTable.id, row.id));
    return;
  }
  const firstName = (row.preferredName?.trim() || row.displayName?.trim() || "").split(/\s+/)[0] || "there";
  try {
    const sent = await sendUpdateEmail({
      updateId: input.updateId,
      userId: row.recipientUserId,
      email: row.email,
      firstName,
      title: update.title,
      summary: update.summary,
      link: update.link,
    });
    await db.update(updateEmailDeliveriesTable).set({
      status: "sent",
      providerMessageId: sent.providerMessageId,
      failureCode: null,
    }).where(eq(updateEmailDeliveriesTable.id, row.id));
  } catch (error) {
    const failureCode = error instanceof Error && /^resend_(?:key_not_configured|http_\d+)$/.test(error.message)
      ? error.message
      : "delivery_error";
    await db.update(updateEmailDeliveriesTable).set({ status: "failed", failureCode }).where(eq(updateEmailDeliveriesTable.id, row.id));
  }
}

async function processBatch(): Promise<boolean> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - BATCH_STALE_AFTER_MS);
  const batch = await db.transaction(async (tx) => {
    const [candidate] = await tx.select().from(updateEmailBatchesTable)
      .where(or(
        eq(updateEmailBatchesTable.status, "queued"),
        and(eq(updateEmailBatchesTable.status, "sending"), lt(updateEmailBatchesTable.updatedAt, staleBefore)),
      ))
      .orderBy(asc(updateEmailBatchesTable.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!candidate) return null;
    const [claimed] = await tx.update(updateEmailBatchesTable).set({
      status: "sending",
      startedAt: candidate.startedAt ?? now,
      updatedAt: now,
    }).where(eq(updateEmailBatchesTable.id, candidate.id)).returning();
    return claimed;
  });
  if (!batch) return false;

  const [update] = await db.select().from(appUpdatesTable).where(eq(appUpdatesTable.id, batch.updateId)).limit(1);
  if (!update) {
    await db.update(updateEmailBatchesTable).set({ status: "completed", failedCount: batch.recipientCount, completedAt: new Date(), updatedAt: new Date() })
      .where(eq(updateEmailBatchesTable.id, batch.id));
    return true;
  }

  const recipients = await db.select({
    id: updateEmailDeliveriesTable.id,
    recipientUserId: updateEmailDeliveriesTable.recipientUserId,
    email: portalUsersTable.verifiedEmail,
    emailEnabled: portalUsersTable.updateEmailsEnabled,
    status: portalUsersTable.status,
    role: portalUsersTable.role,
    preferredName: profilesTable.preferredName,
    displayName: profilesTable.displayName,
  }).from(updateEmailDeliveriesTable)
    .leftJoin(portalUsersTable, eq(portalUsersTable.id, updateEmailDeliveriesTable.recipientUserId))
    .leftJoin(profilesTable, eq(profilesTable.userId, portalUsersTable.id))
    .where(and(eq(updateEmailDeliveriesTable.batchId, batch.id), eq(updateEmailDeliveriesTable.status, "queued")));

  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(EMAIL_CONCURRENCY, recipients.length) }, async () => {
    while (cursor < recipients.length) {
      const row = recipients[cursor++];
      await processRecipient({ batchId: batch.id, updateId: update.id, update, row });
    }
  }));

  const countsByStatus = await db.select({ status: updateEmailDeliveriesTable.status, value: count() })
    .from(updateEmailDeliveriesTable)
    .where(eq(updateEmailDeliveriesTable.batchId, batch.id))
    .groupBy(updateEmailDeliveriesTable.status);
  const counts = Object.fromEntries(countsByStatus.map((item) => [item.status, item.value]));
  const completedAt = new Date();
  await db.update(updateEmailBatchesTable).set({
    status: "completed",
    sentCount: counts.sent ?? 0,
    failedCount: counts.failed ?? 0,
    skippedCount: counts.skipped ?? 0,
    completedAt,
    updatedAt: completedAt,
  }).where(eq(updateEmailBatchesTable.id, batch.id));
  await db.insert(auditEventsTable).values({
    actorUserId: null,
    action: "app_update_email_batch_completed",
    entityType: "update_email_batch",
    entityId: batch.id,
    metadata: {
      recipientCount: batch.recipientCount,
      sentCount: counts.sent ?? 0,
      failedCount: counts.failed ?? 0,
      skippedCount: counts.skipped ?? 0,
    },
  });
  logger.info({ batchId: batch.id, sentCount: counts.sent ?? 0, failedCount: counts.failed ?? 0, skippedCount: counts.skipped ?? 0 }, "Update email batch completed");
  return true;
}

let workerStarted = false;
let workerRunning = false;

export function startAppUpdateEmailWorker(): void {
  if (workerStarted) return;
  workerStarted = true;
  const tick = async () => {
    if (workerRunning) return;
    workerRunning = true;
    try {
      while (await processBatch()) {
        // Drain queued batches in order; each provider call has a fixed timeout and concurrency cap.
      }
    } catch (error) {
      logger.error({ err: error }, "Update email worker could not process a batch");
    } finally {
      workerRunning = false;
    }
  };
  void tick();
  setInterval(() => { void tick(); }, 15_000);
}

export const maxUpdateEmailRecipients = EMAIL_BATCH_LIMIT;
