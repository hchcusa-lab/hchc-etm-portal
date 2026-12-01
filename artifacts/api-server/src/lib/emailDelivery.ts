import { createHmac, timingSafeEqual } from "node:crypto";

export class EmailDeliveryError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "EmailDeliveryError";
  }
}

export async function sendCprRegistrationEmail(input: {
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
}): Promise<void> {
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!from || !apiKey) throw new EmailDeliveryError("email_not_configured", "Email delivery is not configured");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "Idempotency-Key": input.idempotencyKey,
    },
    body: JSON.stringify({ from, to: [input.to], subject: input.subject, text: input.text }),
  });
  // Never log provider bodies: they can contain recipient addresses.
  await response.arrayBuffer();
  if (!response.ok) throw new EmailDeliveryError(`resend_http_${response.status}`, "Registration email could not be sent");
}

export type ResendDeliveryStatus = "delivered" | "bounced" | "suppressed";

export type ResendWebhookEvent = {
  eventId: string;
  messageId: string;
  status: ResendDeliveryStatus;
  occurredAt: Date;
};

function decodeWebhookSecret(secret: string): Buffer {
  const encoded = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  try {
    return Buffer.from(encoded, "base64");
  } catch {
    return Buffer.alloc(0);
  }
}

export function verifyAndParseResendWebhook(input: {
  rawBody: Buffer;
  webhookSecret: string;
  eventId?: string;
  timestamp?: string;
  signature?: string;
  now?: Date;
}): ResendWebhookEvent {
  const eventId = input.eventId?.trim();
  const timestamp = input.timestamp?.trim();
  const signatures = input.signature?.trim().split(/\s+/).flatMap((part) => {
    const separator = part.indexOf(",");
    return separator === -1 ? [] : [part.slice(separator + 1)];
  }) ?? [];
  const timestampSeconds = Number(timestamp);
  const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1000);
  if (!eventId || !timestamp || !Number.isSafeInteger(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > 300) {
    throw new EmailDeliveryError("invalid_webhook_signature", "Invalid Resend webhook signature");
  }
  const secret = decodeWebhookSecret(input.webhookSecret);
  if (secret.length === 0) throw new EmailDeliveryError("invalid_webhook_secret", "Invalid Resend webhook configuration");
  const expected = createHmac("sha256", secret)
    .update(`${eventId}.${timestamp}.${input.rawBody.toString("utf8")}`)
    .digest("base64");
  const expectedBuffer = Buffer.from(expected);
  const valid = signatures.some((signature) => {
    const received = Buffer.from(signature);
    return received.length === expectedBuffer.length && timingSafeEqual(received, expectedBuffer);
  });
  if (!valid) throw new EmailDeliveryError("invalid_webhook_signature", "Invalid Resend webhook signature");

  let payload: unknown;
  try {
    payload = JSON.parse(input.rawBody.toString("utf8"));
  } catch {
    throw new EmailDeliveryError("invalid_webhook_payload", "Invalid Resend webhook payload");
  }
  if (!payload || typeof payload !== "object") throw new EmailDeliveryError("invalid_webhook_payload", "Invalid Resend webhook payload");
  const type = "type" in payload && typeof payload.type === "string" ? payload.type : "";
  const status = ({
    "email.delivered": "delivered",
    "email.bounced": "bounced",
    "email.suppressed": "suppressed",
  } as const)[type as "email.delivered" | "email.bounced" | "email.suppressed"];
  const data = "data" in payload && payload.data && typeof payload.data === "object" ? payload.data : null;
  const messageId = data && "email_id" in data && typeof data.email_id === "string" ? data.email_id.trim() : "";
  const occurredAtValue = "created_at" in payload && typeof payload.created_at === "string" ? payload.created_at : "";
  const occurredAt = new Date(occurredAtValue);
  if (!status || !messageId || Number.isNaN(occurredAt.getTime())) {
    throw new EmailDeliveryError("unsupported_webhook_event", "Unsupported Resend webhook event");
  }
  return { eventId, messageId, status, occurredAt };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

export async function sendPortalInvitationEmail(input: {
  to: string;
  invitationLink: string;
  expiresAt: Date;
  role: string;
  idempotencyKey: string;
}): Promise<{ provider: "resend"; providerMessageId: string | null }> {
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!from) throw new EmailDeliveryError("sender_not_configured", "The Resend sender address is not configured");

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) throw new EmailDeliveryError("resend_key_not_configured", "The Resend API key is not configured");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "Idempotency-Key": input.idempotencyKey,
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: "Your HCHC Executive Portal invitation",
      html: `<p>Your HCHC Executive Portal account is ready.</p><p><a href="${escapeHtml(input.invitationLink)}">Accept your invitation</a></p><p>This ${escapeHtml(input.role)} invitation expires on ${escapeHtml(input.expiresAt.toISOString())}.</p>`,
    }),
  });

  let responseBody: unknown = null;
  try { responseBody = await response.json(); } catch { /* The status code is sufficient for the audited failure. */ }
  if (!response.ok) throw new EmailDeliveryError(`resend_http_${response.status}`, "Resend rejected the invitation email");
  const providerMessageId = typeof responseBody === "object" && responseBody !== null && "id" in responseBody && typeof responseBody.id === "string" ? responseBody.id : null;
  return { provider: "resend", providerMessageId };
}
