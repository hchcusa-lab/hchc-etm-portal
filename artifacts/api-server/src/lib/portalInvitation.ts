import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from "crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import {
  auditEventsTable,
  db,
  intakeSubmissionsTable,
  integrationAdaptersTable,
  invitationDeliveriesTable,
  invitationsTable,
} from "@workspace/db";
import { EmailDeliveryError, sendPortalInvitationEmail } from "./emailDelivery";
import type { IntakeFormType } from "./intakeAdapters";
import { invitationRoleForSource } from "./invitationRole";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const INITIAL_RETRY_DELAY_MS = 15 * 60_000;
const MAX_RETRY_DELAY_MS = 6 * 60 * 60_000;

function tokenEncryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) throw new EmailDeliveryError("session_secret_not_configured", "The invitation signing secret is not configured");
  return createHash("sha256").update(secret).digest();
}

function encryptInvitationToken(token: string): {
  tokenCiphertext: string;
  tokenIv: string;
  tokenTag: string;
} {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tokenEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return {
    tokenCiphertext: ciphertext.toString("base64url"),
    tokenIv: iv.toString("base64url"),
    tokenTag: cipher.getAuthTag().toString("base64url"),
  };
}

function decryptInvitationToken(
  delivery: Pick<
    typeof invitationDeliveriesTable.$inferSelect,
    "tokenCiphertext" | "tokenIv" | "tokenTag"
  >,
): string | null {
  if (!delivery.tokenCiphertext || !delivery.tokenIv || !delivery.tokenTag) return null;
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      tokenEncryptionKey(),
      Buffer.from(delivery.tokenIv, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(delivery.tokenTag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(delivery.tokenCiphertext, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

function nextRetryAt(attemptCount: number, now = new Date()): Date {
  const delay = Math.min(
    INITIAL_RETRY_DELAY_MS * (2 ** Math.max(0, attemptCount - 1)),
    MAX_RETRY_DELAY_MS,
  );
  return new Date(now.getTime() + delay);
}

function audit(
  actorUserId: string | null,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  return db.insert(auditEventsTable).values({ actorUserId, action, entityType, entityId, metadata }).then(() => undefined);
}

function portalInvitationUrl(token: string): string {
  const configuredBase = process.env.PORTAL_PUBLIC_URL?.trim();
  if (!configuredBase) throw new EmailDeliveryError("portal_url_not_configured", "The canonical portal URL is not configured");
  const base = new URL(configuredBase);
  if (base.protocol !== "https:") throw new EmailDeliveryError("portal_url_not_secure", "The canonical portal URL must use HTTPS");
  base.search = "";
  base.hash = `invite=${encodeURIComponent(token)}`;
  return base.toString();
}

export async function createAndDeliverInvitation(input: {
  actorUserId: string | null;
  email: string;
  role: "admin" | "etm";
  expiresInHours: number;
  intakeSubmissionId?: string;
  forceRetry?: boolean;
}) {
  const effectiveRole = invitationRoleForSource(input.role, input.intakeSubmissionId);
  const prepared = await db.transaction(async (tx) => {
    const now = new Date();
    let existingInvite: typeof invitationsTable.$inferSelect | undefined;
    let latestDelivery: typeof invitationDeliveriesTable.$inferSelect | undefined;

    if (input.intakeSubmissionId) {
      await tx.execute(sql`select id from intake_submissions where id = ${input.intakeSubmissionId} for update`);
      const [lockedIntake] = await tx.select({ status: intakeSubmissionsTable.status })
        .from(intakeSubmissionsTable)
        .where(eq(intakeSubmissionsTable.id, input.intakeSubmissionId))
        .limit(1);
      if (lockedIntake?.status !== "approved") throw new Error("The intake is no longer approved");
      [existingInvite] = await tx.select().from(invitationsTable)
        .where(eq(invitationsTable.intakeSubmissionId, input.intakeSubmissionId))
        .limit(1);
      if (existingInvite) {
        [latestDelivery] = await tx.select()
          .from(invitationDeliveriesTable)
          .where(eq(invitationDeliveriesTable.invitationId, existingInvite.id))
          .orderBy(desc(invitationDeliveriesTable.createdAt))
          .limit(1);

        const unconsumedAndActive = !existingInvite.consumedAt && existingInvite.expiresAt > now;
        if (unconsumedAndActive && (latestDelivery?.status === "sent" || latestDelivery?.status === "delivered")) {
          return { invite: existingInvite, delivery: latestDelivery, token: null };
        }
        if (
          unconsumedAndActive
          && latestDelivery
          && (latestDelivery.status === "pending" || latestDelivery.status === "failed" || latestDelivery.status === "bounced" || latestDelivery.status === "suppressed")
        ) {
          const retryDue = input.forceRetry
            || !latestDelivery.nextAttemptAt
            || latestDelivery.nextAttemptAt <= now;
          if (!retryDue) return { invite: existingInvite, delivery: latestDelivery, token: null };

          const token = decryptInvitationToken(latestDelivery);
          if (token) {
            const attemptCount = latestDelivery.attemptCount + 1;
            const [delivery] = await tx.update(invitationDeliveriesTable).set({
              status: "pending",
              attemptCount,
              lastAttemptAt: now,
              nextAttemptAt: nextRetryAt(attemptCount, now),
              failureCode: null,
              failureMessage: null,
            }).where(eq(invitationDeliveriesTable.id, latestDelivery.id)).returning();
            const [invite] = await tx.update(invitationsTable).set({
              email: input.email,
              role: effectiveRole,
              tokenHash: sha256(token),
            }).where(eq(invitationsTable.id, existingInvite.id)).returning();
            await tx.insert(auditEventsTable).values({
              actorUserId: input.actorUserId,
              action: "invitation_delivery_retry_started",
              entityType: "invitation_delivery",
              entityId: delivery.id,
              metadata: {
                invitationId: invite.id,
                attemptCount,
                source: input.actorUserId ? "administrator" : "google_intake_automation",
              },
            });
            return { invite, delivery, token };
          }

          await tx.update(invitationDeliveriesTable).set({
            status: "failed",
            nextAttemptAt: null,
            failureCode: "delivery_token_unrecoverable",
            failureMessage: "A fresh invitation delivery replaced this legacy attempt",
          }).where(eq(invitationDeliveriesTable.id, latestDelivery.id));
        }
      }
    }

    const invitationId = existingInvite?.id ?? randomUUID();
    const expiresAt = new Date(now.getTime() + input.expiresInHours * 3_600_000);
    const token = randomBytes(32).toString("base64url");
    const encryptedToken = encryptInvitationToken(token);
    let invite: typeof invitationsTable.$inferSelect;
    if (input.intakeSubmissionId) {
      const [upserted] = await tx.insert(invitationsTable).values({
        id: invitationId,
        email: input.email,
        tokenHash: sha256(token),
        role: effectiveRole,
        expiresAt,
        createdByUserId: input.actorUserId,
        intakeSubmissionId: input.intakeSubmissionId,
      }).onConflictDoUpdate({
        target: invitationsTable.intakeSubmissionId,
        set: {
          email: input.email,
          tokenHash: sha256(token),
          role: effectiveRole,
          expiresAt,
          consumedAt: null,
          redeemedByUserId: null,
          createdByUserId: input.actorUserId,
        },
      }).returning();
      invite = upserted;
    } else {
      [invite] = await tx.insert(invitationsTable).values({
        id: invitationId,
        email: input.email,
        tokenHash: sha256(token),
        role: effectiveRole,
        expiresAt,
        createdByUserId: input.actorUserId,
      }).returning();
    }
    const [delivery] = await tx.insert(invitationDeliveriesTable).values({
      invitationId: invite.id,
      provider: "resend",
      attemptCount: 1,
      lastAttemptAt: now,
      nextAttemptAt: nextRetryAt(1, now),
      ...encryptedToken,
    }).returning();
    await tx.insert(auditEventsTable).values({
      actorUserId: input.actorUserId,
      action: "invitation_created",
      entityType: "invitation",
      entityId: invite.id,
      metadata: {
        role: invite.role,
        expiresAt: invite.expiresAt.toISOString(),
        intakeSubmissionId: input.intakeSubmissionId ?? null,
        source: input.actorUserId ? "administrator" : "google_intake_automation",
      },
    });
    return { invite, delivery, token };
  });
  if (!prepared.token) return prepared;
  const { invite, delivery: pendingDelivery, token } = prepared;

  try {
    const sent = await sendPortalInvitationEmail({
      to: input.email,
      invitationLink: portalInvitationUrl(token),
      expiresAt: invite.expiresAt,
      role: effectiveRole,
      idempotencyKey: pendingDelivery.id,
    });
    const [delivery] = await db.update(invitationDeliveriesTable).set({
      status: "sent",
      providerMessageId: sent.providerMessageId,
      sentAt: new Date(),
      nextAttemptAt: null,
      tokenCiphertext: null,
      tokenIv: null,
      tokenTag: null,
      failureCode: null,
      failureMessage: null,
    }).where(eq(invitationDeliveriesTable.id, pendingDelivery.id)).returning();
    await db.update(integrationAdaptersTable).set({
      status: "configurable",
      metadata: { provider: "resend", capability: "transactional_email", connected: true },
    }).where(eq(integrationAdaptersTable.provider, "email"));
    await audit(input.actorUserId, "invitation_delivery_sent", "invitation_delivery", delivery.id, {
      invitationId: invite.id,
      provider: delivery.provider,
    });
    return { invite, token, delivery };
  } catch (error) {
    const failureCode = error instanceof EmailDeliveryError ? error.code : "delivery_error";
    const failureMessage = error instanceof EmailDeliveryError ? error.message : "The invitation email could not be delivered";
    const [delivery] = await db.update(invitationDeliveriesTable).set({
      status: "failed",
      nextAttemptAt: nextRetryAt(pendingDelivery.attemptCount),
      failureCode,
      failureMessage,
    }).where(eq(invitationDeliveriesTable.id, pendingDelivery.id)).returning();
    await audit(input.actorUserId, "invitation_delivery_failed", "invitation_delivery", delivery.id, {
      invitationId: invite.id,
      provider: delivery.provider,
      failureCode,
    });
    return { invite, token, delivery };
  }
}

export async function retryDueAutomaticInvitationDeliveries(formType: IntakeFormType): Promise<{
  attempted: number;
  sent: number;
  failed: number;
}> {
  const now = new Date();
  const candidates = await db.select({
    invitationId: invitationsTable.id,
    intakeSubmissionId: intakeSubmissionsTable.id,
    email: invitationsTable.email,
    role: invitationsTable.role,
  }).from(invitationsTable)
    .innerJoin(intakeSubmissionsTable, eq(intakeSubmissionsTable.id, invitationsTable.intakeSubmissionId))
    .where(and(
      isNull(invitationsTable.createdByUserId),
      isNull(invitationsTable.consumedAt),
      eq(intakeSubmissionsTable.formType, formType),
      eq(intakeSubmissionsTable.status, "approved"),
    ))
    .limit(100);

  let attempted = 0;
  let sent = 0;
  let failed = 0;
  for (const candidate of candidates) {
    const [latestDelivery] = await db.select()
      .from(invitationDeliveriesTable)
      .where(eq(invitationDeliveriesTable.invitationId, candidate.invitationId))
      .orderBy(desc(invitationDeliveriesTable.createdAt))
      .limit(1);
    if (
      !latestDelivery
      || latestDelivery.status === "sent"
      || latestDelivery.status === "delivered"
      || (latestDelivery.nextAttemptAt !== null && latestDelivery.nextAttemptAt > now)
    ) continue;

    attempted += 1;
    const result = await createAndDeliverInvitation({
      actorUserId: null,
      email: candidate.email,
      role: candidate.role,
      expiresInHours: 168,
      intakeSubmissionId: candidate.intakeSubmissionId,
    });
    if (result.delivery.status === "sent") sent += 1;
    else failed += 1;
  }
  return { attempted, sent, failed };
}