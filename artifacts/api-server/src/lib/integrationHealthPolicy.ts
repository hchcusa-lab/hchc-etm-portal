import { normalizeProviderLaunchUrl, type IntegrationProvider } from "./integrationPolicy.ts";

export const HEALTH_INTERVAL_MS = 15 * 60_000;
export const HEALTH_STALE_MS = 3 * HEALTH_INTERVAL_MS;
export const HEALTH_AUDIT_INTERVAL_MS = 6 * 60 * 60_000;
export type HealthState = {
  healthStatus: "unknown" | "available" | "unavailable";
  healthCheckedAt: Date | null;
  healthLastSuccessAt: Date | null;
  healthFailures: number;
  healthLastAuditAt: Date | null;
};

/** Health uses the existing metadata column so old databases need no startup DDL. */
export function readHealthState(metadata: Record<string, unknown>): HealthState {
  const value = metadata.health;
  const health = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
  const date = (value: unknown) => {
    if (typeof value !== "string") return null;
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  };
  return {
    healthStatus: health.healthStatus === "available" || health.healthStatus === "unavailable" ? health.healthStatus : "unknown",
    healthCheckedAt: date(health.healthCheckedAt),
    healthLastSuccessAt: date(health.healthLastSuccessAt),
    healthLastAuditAt: date(health.healthLastAuditAt),
    healthFailures: typeof health.healthFailures === "number" && Number.isSafeInteger(health.healthFailures) && health.healthFailures >= 0
      ? health.healthFailures : 0,
  };
}

export function serializeHealthState(health: HealthState): Record<string, unknown> {
  return {
    ...health,
    healthCheckedAt: health.healthCheckedAt?.toISOString() ?? null,
    healthLastSuccessAt: health.healthLastSuccessAt?.toISOString() ?? null,
    healthLastAuditAt: health.healthLastAuditAt?.toISOString() ?? null,
  };
}

export type ProbeResult = { available: true } | {
  available: false;
  reason: "origin_not_approved" | "request_failed" | "http_error";
};

/** HEAD only: no credentials, response payloads, redirect traversal or error text. */
export async function probeProviderOrigin(
  provider: IntegrationProvider,
  value: string,
  fetcher: typeof fetch = fetch,
): Promise<ProbeResult> {
  let origin: string;
  try {
    origin = normalizeProviderLaunchUrl(provider, value);
  } catch {
    return { available: false, reason: "origin_not_approved" };
  }
  try {
    const response = await fetcher(origin, {
      method: "HEAD",
      redirect: "manual",
      credentials: "omit",
      signal: AbortSignal.timeout(5000),
    });
    // A redirect or sign-in barrier proves the origin responds, not that login works.
    const available = (response.status >= 200 && response.status < 400)
      || [401, 403, 405].includes(response.status);
    // Discard any noncompliant HEAD response stream without inspecting it.
    await response.body?.cancel();
    return available ? { available: true } : { available: false, reason: "http_error" };
  } catch {
    return { available: false, reason: "request_failed" };
  }
}

export function nextHealthState(
  previous: { healthFailures: number; healthLastAuditAt: Date | null; healthLastSuccessAt: Date | null },
  result: ProbeResult,
  now: Date,
) {
  const healthFailures = result.available ? 0 : Math.min(previous.healthFailures + 1, 1_000_000);
  const shouldAudit = !result.available && healthFailures >= 2
    && (!previous.healthLastAuditAt || now.getTime() - previous.healthLastAuditAt.getTime() >= HEALTH_AUDIT_INTERVAL_MS);
  return {
    shouldAudit,
    values: {
      healthStatus: result.available ? "available" as const : "unavailable" as const,
      healthCheckedAt: now,
      healthLastSuccessAt: result.available ? now : previous.healthLastSuccessAt,
      healthFailures,
      healthLastAuditAt: shouldAudit ? now : previous.healthLastAuditAt,
    },
  };
}

export function visibleHealthStatus(connection: {
  status: string;
  healthStatus: "unknown" | "available" | "unavailable";
  healthCheckedAt: Date | null;
}, now = Date.now()) {
  if (connection.status !== "configurable" || !connection.healthCheckedAt) return "unknown";
  return now - connection.healthCheckedAt.getTime() > HEALTH_STALE_MS ? "stale" : connection.healthStatus;
}
