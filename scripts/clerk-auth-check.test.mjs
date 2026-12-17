import assert from "node:assert/strict";
import test from "node:test";
import { checkClerkDevelopmentKeys } from "./clerk-auth-check.mjs";

const publishableKey = `pk_test_${Buffer.from("offline-auth-test.clerk.accounts.dev$").toString("base64")}`;
const env = { CLERK_PUBLISHABLE_KEY: publishableKey, CLERK_SECRET_KEY: "sk_test_fixture_not_a_credential" };
const jwks = { keys: [{ kid: "fixture", kty: "RSA", n: "fixture-modulus", e: "AQAB" }] };

function responses(overrides = {}) {
  return async (url, options) => {
    assert.equal(options.redirect, "error");
    assert.ok(options.signal);
    if (url.startsWith("https://api.clerk.com/")) {
      assert.equal(options.headers.Authorization, `Bearer ${env.CLERK_SECRET_KEY}`);
    } else {
      assert.equal(options.headers, undefined);
    }
    const body = url.endsWith("/instance") ? { environment_type: "development" } : jwks;
    return new Response(JSON.stringify(overrides[url] ?? body), { status: 200 });
  };
}

test("missing credentials fail before any network request", async () => {
  await assert.rejects(checkClerkDevelopmentKeys({}, () => assert.fail("Unexpected network request")), /already configured/);
});

test("production or mixed credentials are never sent", async () => {
  for (const credentials of [
    { ...env, CLERK_SECRET_KEY: "sk_live_fixture_not_a_credential" },
    { ...env, CLERK_PUBLISHABLE_KEY: "pk_live_fixture_not_a_credential" },
  ]) {
    await assert.rejects(checkClerkDevelopmentKeys(credentials, () => assert.fail("Unexpected network request")), /development credentials only/);
  }
});

test("mismatched frontend configuration is rejected locally", async () => {
  await assert.rejects(checkClerkDevelopmentKeys({ ...env, VITE_CLERK_PUBLISHABLE_KEY: "different" },
    () => assert.fail("Unexpected network request")), /do not match/);
});

test("untrusted or malformed publishable-key hosts are never contacted", async () => {
  for (const host of ["localhost$", "127.0.0.1$", "api.example.com$", "offline-auth-test.clerk.accounts.dev"]) {
    await assert.rejects(checkClerkDevelopmentKeys({
      ...env, CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from(host).toString("base64")}`,
    }, () => assert.fail("Unexpected network request")), /invalid format|supported Clerk development host/);
  }
});

test("a verified development key pair returns status only", async () => {
  assert.deepEqual(await checkClerkDevelopmentKeys({ ...env, VITE_CLERK_PUBLISHABLE_KEY: publishableKey }, responses()), {
    developmentInstanceConfirmed: true, keyPairMatches: true, frontendConfigured: true,
  });
});

test("keys from different development instances fail closed", async () => {
  await assert.rejects(checkClerkDevelopmentKeys(env, responses({
    "https://api.clerk.com/v1/jwks": { keys: [{ ...jwks.keys[0], n: "other-instance" }] },
  })), /verification failed/);
});

test("HTTP, network, malformed, and production-instance responses are sanitized", async () => {
  for (const request of [
    async () => new Response(env.CLERK_SECRET_KEY, { status: 401 }),
    async () => { throw new Error(env.CLERK_SECRET_KEY); },
    async () => new Response("invalid json"),
    responses({ "https://api.clerk.com/v1/instance": { environment_type: "production" } }),
    responses({ "https://api.clerk.com/v1/jwks": { keys: [null] } }),
  ]) {
    await assert.rejects(checkClerkDevelopmentKeys(env, request), error => {
      assert.match(error.message, /verification failed/);
      assert.equal(error.message.includes(env.CLERK_SECRET_KEY), false);
      assert.equal(error.message.includes(publishableKey), false);
      return true;
    });
  }
});
