import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { verifyAndParseResendWebhook } from "./emailDelivery.ts";

test("verifies and parses a delivered Resend webhook", () => {
  const secretBytes = Buffer.from("test webhook secret");
  const secret = `whsec_${secretBytes.toString("base64")}`;
  const rawBody = Buffer.from(JSON.stringify({
    type: "email.delivered",
    created_at: "2026-09-06T12:00:00.000Z",
    data: { email_id: "provider-message-1", subject: "must not be audited" },
  }));
  const eventId = "event-1";
  const timestamp = String(new Date("2026-09-06T12:00:00.000Z").getTime() / 1000);
  const signature = createHmac("sha256", secretBytes)
    .update(`${eventId}.${timestamp}.${rawBody.toString("utf8")}`)
    .digest("base64");
  const event = verifyAndParseResendWebhook({
    rawBody,
    webhookSecret: secret,
    eventId,
    timestamp,
    signature: `v1,${signature}`,
    now: new Date("2026-09-06T12:00:30.000Z"),
  });
  assert.deepEqual(event, {
    eventId,
    messageId: "provider-message-1",
    status: "delivered",
    occurredAt: new Date("2026-09-06T12:00:00.000Z"),
  });
});

test("rejects a webhook with an invalid signature", () => {
  assert.throws(() => verifyAndParseResendWebhook({
    rawBody: Buffer.from("{}"),
    webhookSecret: `whsec_${Buffer.from("secret").toString("base64")}`,
    eventId: "event-1",
    timestamp: "1788696000",
    signature: "v1,invalid",
    now: new Date("2026-09-06T12:00:00.000Z"),
  }), /Invalid Resend webhook signature/);
});