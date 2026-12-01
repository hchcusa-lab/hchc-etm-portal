import assert from "node:assert/strict";
import test from "node:test";
import { canReuseIntakeInvitation } from "./invitationLifecycle.ts";

const now = new Date("2026-08-27T20:00:00.000Z");

test("initial approval creates an invitation", () => {
  assert.equal(canReuseIntakeInvitation({ now }), false);
});

test("a failed delivery is retried", () => {
  assert.equal(canReuseIntakeInvitation({
    deliveryStatus: "failed",
    deliveryCreatedAt: new Date(now.getTime() - 60_000),
    now,
  }), false);
});

test("an active sent invitation is reused", () => {
  assert.equal(canReuseIntakeInvitation({
    consumedAt: null,
    deliveryStatus: "sent",
    deliveryCreatedAt: new Date(now.getTime() - 60_000),
    now,
  }), true);
});

test("rejection revokes reuse of a previously sent invitation", () => {
  assert.equal(canReuseIntakeInvitation({
    consumedAt: new Date(now.getTime() - 30_000),
    deliveryStatus: "sent",
    deliveryCreatedAt: new Date(now.getTime() - 60_000),
    now,
  }), false);
});

test("reapproval replaces the consumed invitation with a fresh delivery", () => {
  assert.equal(canReuseIntakeInvitation({
    consumedAt: new Date(now.getTime() - 30_000),
    deliveryStatus: "sent",
    deliveryCreatedAt: new Date(now.getTime() - 60_000),
    now,
  }), false);
});