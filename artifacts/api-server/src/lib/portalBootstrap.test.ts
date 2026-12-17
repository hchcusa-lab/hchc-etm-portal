import assert from "node:assert/strict";
import test from "node:test";
import { canBootstrapPortalAdmin, isConfiguredAdminEmail } from "./portalBootstrap.ts";

const productionConfig = {
  nodeEnv: "production",
  configuredEmail: "admin@hchcusa.app",
  verifiedEmail: "admin@hchcusa.app",
  hasAnyPortalUser: false,
};

test("allows the configured verified email to bootstrap production", () => {
  assert.equal(canBootstrapPortalAdmin(productionConfig), true);
});

test("normalizes the configured and verified email before matching", () => {
  assert.equal(canBootstrapPortalAdmin({
    ...productionConfig,
    configuredEmail: " Admin@HCHCUSA.APP ",
    verifiedEmail: "ADMIN@hchcusa.app",
  }), true);
});

test("rejects a different verified email in production", () => {
  assert.equal(canBootstrapPortalAdmin({
    ...productionConfig,
    verifiedEmail: "other@hchcusa.app",
  }), false);
});

test("rejects production bootstrap when no allowlist is configured", () => {
  assert.equal(canBootstrapPortalAdmin({
    ...productionConfig,
    configuredEmail: undefined,
  }), false);
});

test("closes bootstrap once any portal user exists", () => {
  assert.equal(canBootstrapPortalAdmin({
    ...productionConfig,
    hasAnyPortalUser: true,
  }), false);
});

test("preserves development first-user bootstrap", () => {
  assert.equal(canBootstrapPortalAdmin({
    nodeEnv: "development",
    configuredEmail: undefined,
    verifiedEmail: "anyone@example.com",
    hasAnyPortalUser: false,
  }), true);
});

test("recognizes only the configured verified administrator email", () => {
  assert.equal(isConfiguredAdminEmail(productionConfig), true);
  assert.equal(isConfiguredAdminEmail({
    ...productionConfig,
    verifiedEmail: "other@hchcusa.app",
  }), false);
  assert.equal(isConfiguredAdminEmail({
    ...productionConfig,
    configuredEmail: undefined,
  }), false);
});