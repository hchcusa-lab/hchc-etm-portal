import assert from "node:assert/strict";
import test from "node:test";
import {
  canRoleAccessProvider,
  normalizeProviderLaunchUrl,
} from "./integrationPolicy.ts";

test("accepts a built-in approved provider origin", () => {
  assert.equal(normalizeProviderLaunchUrl("meetings", "https://zoom.us"), "https://zoom.us");
});

test("accepts a provider-specific origin supplied by server configuration", () => {
  const previous = process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
  process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = "moodle=https://learn.hchcusa.com";
  try {
    assert.equal(normalizeProviderLaunchUrl("moodle", "https://learn.hchcusa.com"), "https://learn.hchcusa.com");
  } finally {
    if (previous === undefined) delete process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
    else process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = previous;
  }
});

test("does not allow configured origins to override the CNA Buddy destination", () => {
  const previous = process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
  process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = "cna_buddy=https://training.example.com";
  try {
    assert.throws(() =>
      normalizeProviderLaunchUrl("cna_buddy", "https://training.example.com"),
    );
    assert.equal(
      normalizeProviderLaunchUrl("cna_buddy", "https://cnabuddy.app"),
      "https://cnabuddy.app",
    );
  } finally {
    if (previous === undefined) delete process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
    else process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = previous;
  }
});

for (const unsafeUrl of [
  "http://zoom.us",
  "https://user:password@zoom.us",
  "https://zoom.us/meeting/secret",
  "https://zoom.us?token=secret",
  "https://zoom.us#secret",
  "https://evil.example.com",
]) {
  test(`rejects unsafe or unapproved destination ${unsafeUrl}`, () => {
    assert.throws(() => normalizeProviderLaunchUrl("meetings", unsafeUrl));
  });
}

test("enforces provider role entitlements", () => {
  assert.equal(canRoleAccessProvider("etm", "meetings"), true);
  assert.equal(canRoleAccessProvider("etm", "google_intake"), false);
  assert.equal(canRoleAccessProvider("admin", "google_intake"), true);
});