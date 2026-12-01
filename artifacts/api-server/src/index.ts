import path from "node:path";
import { reconcileReferenceData, runDatabaseMigrations } from "@workspace/db";
import app from "./app";
import { startGoogleSheetsIntakePoller } from "./lib/googleSheetsIntakePoller";
import { logger } from "./lib/logger";
import { startDocumentUploadCleanup } from "./routes/storage";
import { startAppUpdateEmailWorker } from "./lib/appUpdateEmails";
import { startIntegrationHealthMonitor } from "./lib/integrationHealth";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function start(): Promise<void> {
  await runDatabaseMigrations(path.resolve(__dirname, "migrations"));
  await reconcileReferenceData(path.resolve(__dirname, "avatar-assets.json"));

  app.listen(port, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }

    logger.info({ port }, "Server listening");
    startDocumentUploadCleanup();
    startGoogleSheetsIntakePoller();
    startAppUpdateEmailWorker();
    startIntegrationHealthMonitor();
  });
}

void start().catch((err: unknown) => {
  logger.fatal({ err }, "Database migration or API startup failed");
  process.exit(1);
});
