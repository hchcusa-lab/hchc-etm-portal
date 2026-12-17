import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { eq, inArray } from "drizzle-orm";

test("real Clerk middleware enforces isolated portal authentication and authorization", async t => {
  assert.notEqual(process.env.NODE_ENV, "production", "Authentication fixtures must never run in production.");
  const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
  assert.ok(databaseUrl, "Set AUTH_TEST_DATABASE_URL to a local disposable portal_auth_test database; no Clerk credentials are required.");
  let target: URL;
  try { target = new URL(databaseUrl); } catch { throw new Error("AUTH_TEST_DATABASE_URL must be a valid local PostgreSQL URL."); }
  assert.equal(target.protocol, "postgresql:");
  assert.equal(target.pathname, "/portal_auth_test", "Use the dedicated disposable portal_auth_test database.");
  assert.ok(["", "localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Only a local test database is accepted.");
  const socket = target.searchParams.get("host");
  assert.ok(!socket || socket === "/var/run/postgresql", "Only the local PostgreSQL socket is accepted.");
  assert.ok(target.searchParams.size <= 1, "Duplicate connection options are not accepted.");
  assert.deepEqual([...target.searchParams.keys()].filter(key => !["host"].includes(key)), []);

  process.env.DATABASE_URL = databaseUrl;
  process.env.NODE_ENV = "test";
  process.env.LOG_LEVEL = "silent";
  for (const name of ["CLERK_SECRET_KEY", "CLERK_MACHINE_SECRET_KEY", "CLERK_API_URL", "CLERK_PROXY_URL", "CLERK_DOMAIN", "CLERK_IS_SATELLITE", "PORTAL_BOOTSTRAP_ADMIN_EMAIL"]) {
    delete process.env[name];
  }
  process.env.CLERK_TELEMETRY_DISABLED = "true";
  process.env.CLERK_SECRET_KEY = `sk_test_${randomBytes(24).toString("hex")}`;
  const issuer = "https://offline-auth-test.clerk.accounts.dev";
  process.env.CLERK_PUBLISHABLE_KEY = `pk_test_${Buffer.from(`${new URL(issuer).hostname}$`).toString("base64")}`;
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.CLERK_JWT_KEY = publicKey.export({ type: "spki", format: "pem" }).toString();

  const originalFetch = globalThis.fetch;
  let externalRequests = 0;
  globalThis.fetch = (input, options) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
      externalRequests++;
      throw new Error("External network access is forbidden in offline authentication tests.");
    }
    return originalFetch(input, options);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const { db, pool, portalUsersTable, profilesTable, legalPolicyAcceptancesTable, auditEventsTable } = await import("@workspace/db");
  const ids: string[] = [];
  let server: ReturnType<typeof createServer> | undefined;
  t.after(async () => {
    server?.closeAllConnections();
    server?.close();
    try {
      if (ids.length) {
        await db.delete(auditEventsTable).where(inArray(auditEventsTable.actorUserId, ids));
        await db.delete(legalPolicyAcceptancesTable).where(inArray(legalPolicyAcceptancesTable.userId, ids));
        await db.delete(portalUsersTable).where(inArray(portalUsersTable.id, ids));
      }
    } finally { await pool.end(); }
  });
  const { default: app } = await import("../app");
  const { recordLegalPolicyAcceptance } = await import("./legalPolicies");
  const { currentLegalPolicies } = await import("./legalPolicyCatalog");
  const run = randomUUID();
  const users = await db.insert(portalUsersTable).values([
    { clerkUserId: `user_auth_test_admin_${run}`, verifiedEmail: `admin-${run}@example.com`, role: "admin" as const, status: "active" as const },
    { clerkUserId: `user_auth_test_member_${run}`, verifiedEmail: `member-${run}@example.com`, role: "etm" as const, status: "active" as const },
    { clerkUserId: `user_auth_test_other_${run}`, verifiedEmail: `other-${run}@example.com`, role: "etm" as const, status: "active" as const },
    { clerkUserId: `user_auth_test_suspended_${run}`, verifiedEmail: `suspended-${run}@example.com`, role: "admin" as const, status: "suspended" as const },
    { clerkUserId: `user_auth_test_pending_${run}`, verifiedEmail: `pending-${run}@example.com`, role: "etm" as const, status: "pending" as const },
    { clerkUserId: `user_auth_test_policy_${run}`, verifiedEmail: `policy-${run}@example.com`, role: "etm" as const, status: "active" as const },
  ]).returning();
  const [admin, member, other, suspended, pending, policyRequired] = users;
  ids.push(...users.map(user => user.id));
  await db.insert(profilesTable).values(users.map(user => ({ userId: user.id, displayName: user.clerkUserId })));
  for (const user of users.filter(user => user !== policyRequired)) {
    await db.transaction(tx => recordLegalPolicyAcceptance(tx, user, currentLegalPolicies.map(policy => policy.id), null));
  }
  server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;

  function token(userId: string, claims: Record<string, unknown> = {}, signingKey = privateKey) {
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "offline-test-key" })).toString("base64url");
    const body = Buffer.from(JSON.stringify({
      iss: issuer, sub: userId, sid: `sess_auth_test_${run}`, azp: base,
      iat: now - 5, nbf: now - 5, exp: now + 120, ...claims,
    })).toString("base64url");
    const input = `${header}.${body}`;
    return `${input}.${sign("RSA-SHA256", Buffer.from(input), signingKey).toString("base64url")}`;
  }
  const request = (path: string, bearer?: string, options: RequestInit = {}) => fetch(`${base}${path}`, {
    ...options, redirect: "manual",
    headers: { ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}), ...options.headers },
  });

  await t.test("anonymous and forged bearer requests cannot read protected data", async () => {
    for (const bearer of [undefined, "not-a-session-token"]) {
      assert.equal((await request("/api/portal/me", bearer)).status, 401);
      assert.equal((await request("/api/admin/overview", bearer)).status, 401);
    }
  });
  await t.test("the real SDK accepts a correctly signed session", async () => {
    const response = await request("/api/portal/me", token(member.clerkUserId));
    assert.equal(response.status, 200);
    const me = await response.json() as { id: string; role: string };
    assert.equal(me.id, member.id);
    assert.equal(me.role, "etm");
  });
  await t.test("expired and wrongly signed sessions fail closed", async () => {
    const expired = token(member.clerkUserId, { exp: Math.floor(Date.now() / 1000) - 60 });
    const unrelatedKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    assert.equal((await request("/api/portal/me", expired)).status, 401);
    assert.equal((await request("/api/portal/me", token(member.clerkUserId, {}, unrelatedKey))).status, 401);
  });
  await t.test("portal status and required policies remain enforced after valid authentication", async () => {
    for (const user of [suspended, pending]) {
      assert.equal((await request("/api/portal/me", token(user.clerkUserId))).status, 403);
    }
    const response = await request("/api/portal/me", token(policyRequired.clerkUserId));
    assert.equal(response.status, 403);
    assert.equal((await response.json() as { code: string }).code, "POLICY_REVIEW_REQUIRED");
    assert.equal((await request("/api/portal/legal-policies", token(policyRequired.clerkUserId))).status, 200);
  });
  await t.test("members cannot use administrator routes but administrators can", async () => {
    assert.equal((await request("/api/admin/overview", token(member.clerkUserId))).status, 403);
    assert.equal((await request("/api/admin/overview", token(admin.clerkUserId))).status, 200);
  });
  await t.test("profile writes remain scoped to the authenticated member", async () => {
    const response = await request("/api/portal/profile", token(member.clerkUserId), {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ displayName: "Updated synthetic member", userId: other.id }),
    });
    assert.equal(response.status, 200);
    const [updated] = await db.select().from(profilesTable).where(eq(profilesTable.userId, member.id));
    const [unchanged] = await db.select().from(profilesTable).where(eq(profilesTable.userId, other.id));
    assert.equal(updated.displayName, "Updated synthetic member");
    assert.equal(unchanged.displayName, other.clerkUserId);
  });
  await t.test("custom userId claims cannot replace the verified session subject", async () => {
    const response = await request("/api/portal/me", token(member.clerkUserId, { userId: admin.clerkUserId }));
    assert.equal(response.status, 200);
    assert.equal((await response.json() as { id: string }).id, member.id);
    assert.equal((await request("/api/admin/overview", token(member.clerkUserId, { userId: admin.clerkUserId }))).status, 403);
  });
  await t.test("custom claims alone cannot establish portal or invitation identity", async () => {
    const bearer = token(member.clerkUserId, { sub: undefined, userId: admin.clerkUserId });
    assert.equal((await request("/api/portal/me", bearer)).status, 401);
    const response = await request("/api/invitations/redeem", bearer, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token: "x".repeat(43), versionIds: currentLegalPolicies.map(policy => policy.id),
        acceptTerms: true, acceptAcceptableUse: true, acknowledgePrivacy: true,
      }),
    });
    assert.equal(response.status, 401);
  });
  assert.equal(externalRequests, 0, "No Clerk or provider network request may be required.");
});
