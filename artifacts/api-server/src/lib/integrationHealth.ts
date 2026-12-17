import { and, eq } from "drizzle-orm";
import { auditEventsTable, db, integrationAdaptersTable } from "@workspace/db";
import { integrationProviders } from "./integrationPolicy";
import { HEALTH_INTERVAL_MS, nextHealthState, probeProviderOrigin, readHealthState, serializeHealthState } from "./integrationHealthPolicy";
import { logger } from "./logger";

export async function checkIntegrationHealth(): Promise<void> {
  for (const [provider, policy] of Object.entries(integrationProviders)) {
    if (!policy.workspace) continue;
    await db.transaction(async (tx) => {
      const [connection] = await tx.select().from(integrationAdaptersTable).where(and(
        eq(integrationAdaptersTable.provider, provider as keyof typeof integrationProviders),
        eq(integrationAdaptersTable.status, "configurable"),
      )).for("update", { skipLocked: true }).limit(1);
      if (!connection) return;
      const health = readHealthState(connection.metadata);
      if (health.healthCheckedAt && Date.now() - health.healthCheckedAt.getTime() < HEALTH_INTERVAL_MS) return;
      // The row lock prevents duplicate probes/audits across replicas and races with edits.
      const result = await probeProviderOrigin(connection.provider,
        typeof connection.metadata.launchUrl === "string" ? connection.metadata.launchUrl : "");
      const { values, shouldAudit } = nextHealthState(health, result, new Date());
      await tx.update(integrationAdaptersTable).set({
        metadata: { ...connection.metadata, health: serializeHealthState(values) },
        // Monitoring must not change the administrator's settings timestamp.
        updatedAt: connection.updatedAt,
      }).where(eq(integrationAdaptersTable.id, connection.id));
      if (shouldAudit && !result.available) {
        await tx.insert(auditEventsTable).values({
          actorUserId: null,
          action: "integration_unavailable",
          entityType: "integration",
          entityId: connection.provider,
          metadata: { provider: connection.provider, reason: result.reason, consecutiveFailures: values.healthFailures },
        });
      }
    });
  }
}

export function startIntegrationHealthMonitor(): void {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await checkIntegrationHealth();
    } catch {
      // Never log upstream errors, bodies, URLs or credentials.
      logger.error("Provider health monitor could not complete its checks");
    } finally {
      running = false;
    }
  };
  void run();
  const timer = setInterval(() => void run(), 60_000);
  timer.unref();
}
