import assert from "node:assert/strict";
import test from "node:test";
import {
  HEALTH_AUDIT_INTERVAL_MS, HEALTH_STALE_MS,
  nextHealthState, probeProviderOrigin, visibleHealthStatus, readHealthState, serializeHealthState,
} from "./integrationHealthPolicy.ts";

test("only approved origins are probed, never paths or credentials", async () => {
  for (const value of ["https://evil.example", "https://zoom.us?token=private", "https://user:secret@zoom.us", "https://zoom.us/private"]) {
    assert.deepEqual(await probeProviderOrigin("meetings", value, async () => {
      assert.fail("must not fetch");
    }), { available: false, reason: "origin_not_approved" });
  }
});

test("checks are bounded credential-free HEAD requests and never traverse redirects", async () => {
  let calls = 0;
  const result = await probeProviderOrigin("meetings", "https://zoom.us", async (url, options) => {
    calls++;
    assert.equal(url, "https://zoom.us");
    assert.equal(options?.method, "HEAD");
    assert.equal(options?.redirect, "manual");
    assert.equal(options?.credentials, "omit");
    assert.equal(options?.headers, undefined);
    assert.equal(options?.body, undefined);
    assert.ok(options?.signal instanceof AbortSignal);
    return new Response(null, { status: 302, headers: { Location: "http://127.0.0.1/secret" } });
  });
  assert.equal(calls, 1);
  assert.deepEqual(result, { available: true });
});

test("sign-in barriers and HEAD unsupported responses prove origin reachability", async () => {
  for (const status of [200, 204, 301, 401, 403, 405]) {
    assert.deepEqual(await probeProviderOrigin("meetings", "https://zoom.us",
      async () => new Response(null, { status })), { available: true });
  }
});

test("failures are sanitized and response bodies are discarded, not read", async () => {
  for (const status of [404, 429, 500, 503]) {
    let cancelled = false;
    const body = new ReadableStream({ cancel() { cancelled = true; } });
    const result = await probeProviderOrigin("meetings", "https://zoom.us",
      async () => new Response(body, { status }));
    assert.deepEqual(result, { available: false, reason: "http_error" });
    assert.equal(cancelled, true);
  }
  for (const error of [new Error("credential and private response"), new DOMException("secret", "TimeoutError")]) {
    assert.deepEqual(await probeProviderOrigin("meetings", "https://zoom.us", async () => { throw error; }),
      { available: false, reason: "request_failed" });
  }
});

test("repeated failures audit at most every six hours; success preserves history and resets failures", () => {
  const now = new Date("2026-11-24T12:00:00Z");
  const previous = { healthFailures: 0, healthLastAuditAt: null, healthLastSuccessAt: new Date(now.getTime() - 1000) };
  const failure = { available: false as const, reason: "request_failed" as const };
  const first = nextHealthState(previous, failure, now);
  assert.equal(first.shouldAudit, false);
  assert.equal(first.values.healthStatus, "unavailable");
  const second = nextHealthState(first.values, failure, now);
  assert.equal(second.shouldAudit, true);
  assert.equal(second.values.healthLastSuccessAt, previous.healthLastSuccessAt);
  const suppressed = nextHealthState(second.values, failure, new Date(now.getTime() + 1000));
  assert.equal(suppressed.shouldAudit, false);
  assert.equal(nextHealthState(suppressed.values, failure, new Date(now.getTime() + HEALTH_AUDIT_INTERVAL_MS)).shouldAudit, true);
  const recovered = nextHealthState(second.values, { available: true }, now);
  assert.equal(recovered.values.healthFailures, 0);
  assert.equal(recovered.values.healthStatus, "available");
  assert.equal(recovered.values.healthLastSuccessAt, now);
  assert.equal(recovered.values.healthLastAuditAt, now);
});

test("stale checks cannot permanently block members or claim current availability", () => {
  const now = Date.now();
  const connection = { status: "configurable", healthStatus: "unavailable" as const, healthCheckedAt: new Date(now) };
  assert.equal(visibleHealthStatus(connection, now), "unavailable");
  assert.equal(visibleHealthStatus(connection, now + HEALTH_STALE_MS + 1), "stale");
  assert.equal(visibleHealthStatus({ ...connection, healthCheckedAt: null }, now), "unknown");
  assert.equal(visibleHealthStatus({ ...connection, status: "disconnected" }, now), "unknown");
});

test("health metadata survives JSON storage and legacy rows need no schema change", () => {
  assert.deepEqual(readHealthState({ launchUrl: "https://zoom.us" }), {
    healthStatus: "unknown", healthCheckedAt: null, healthLastSuccessAt: null,
    healthFailures: 0, healthLastAuditAt: null,
  });
  const now = new Date("2026-11-24T12:00:00Z");
  const original = {
    healthStatus: "available" as const, healthCheckedAt: now, healthLastSuccessAt: now,
    healthFailures: 0, healthLastAuditAt: now,
  };
  assert.deepEqual(readHealthState(JSON.parse(JSON.stringify({ health: serializeHealthState(original) }))), original);
  const invalid = readHealthState({ health: {
    healthStatus: "unsafe", healthCheckedAt: "bad-date", healthLastAuditAt: {}, healthFailures: -1,
  } });
  assert.equal(invalid.healthStatus, "unknown");
  assert.equal(invalid.healthCheckedAt, null);
  assert.equal(invalid.healthLastAuditAt, null);
  assert.equal(invalid.healthFailures, 0);
});
