import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { build } from "esbuild";

test("approval mode imports new sheet responses as submitted without sending or retrying invitations", { timeout: 10_000 }, async () => {
  const keys = [
    "GOOGLE_INTAKE_AUTO_INVITE", "GOOGLE_INTAKE_AUTO_INVITE_WEBHOOK",
    "GOOGLE_INTAKE_SPREADSHEET_ID", "GOOGLE_INTAKE_SHEET_NAME",
    "GOOGLE_INTAKE_FORM_TYPE", "GOOGLE_INTAKE_AUTO_INVITE_START_ROW",
    "GOOGLE_INTAKE_AUTO_INVITE_AFTER",
  ];
  const previous = keys.map(key => process.env[key]);
  const stateKey = `intake-review-test:${randomUUID()}`;
  const inserted: Array<{ table: string; values: Record<string, unknown> }> = [];
  let sent = 0;
  let retried = 0;
  let metadata: Record<string, unknown> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let resolvePoll!: () => void;
  let rejectPoll!: (error: Error) => void;
  const finished = new Promise<void>((resolve, reject) => {
    resolvePoll = resolve;
    rejectPoll = reject;
  });
  const state = {
    connectors: class {
      async proxy(_provider: string, path: string) {
        return {
          ok: true,
          json: async () => ({
            values: decodeURIComponent(path).endsWith("!A1:ZZ1")
              ? [["Timestamp", "Email Address"]]
              : [["11/24/2026 08:00:00", "executive@company.invalid"]],
          }),
        };
      }
    },
    db: {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
      insert: (table: string) => ({
        values: (values: Record<string, unknown>) => {
          inserted.push({ table, values });
          return {
            onConflictDoNothing: () => ({ returning: async () => [{ id: "synthetic-intake" }] }),
            onConflictDoUpdate: async () => { metadata = values.metadata as Record<string, unknown>; },
          };
        },
      }),
    },
    logger: {
      info: (_data: unknown, message: string) => {
        if (message === "Google intake poll completed") resolvePoll();
      },
      error: () => rejectPoll(new Error("Synthetic intake poll failed")),
    },
    send: async () => { sent++; throw new Error("Unexpected invitation"); },
    retry: async () => { retried++; throw new Error("Unexpected retry"); },
    setInterval: () => {
      timer = setInterval(() => {}, 60_000);
      return timer;
    },
  };
  const globals = globalThis as unknown as Record<string, unknown>;
  globals[stateKey] = state;
  try {
    Object.assign(process.env, {
      GOOGLE_INTAKE_AUTO_INVITE: "false",
      GOOGLE_INTAKE_AUTO_INVITE_WEBHOOK: "true",
      GOOGLE_INTAKE_SPREADSHEET_ID: "synthetic-sheet",
      GOOGLE_INTAKE_SHEET_NAME: "Responses",
      GOOGLE_INTAKE_FORM_TYPE: "executive_team",
      GOOGLE_INTAKE_AUTO_INVITE_START_ROW: "2",
      GOOGLE_INTAKE_AUTO_INVITE_AFTER: "11/01/2026 00:00:00",
    });
    const access = `globalThis[${JSON.stringify(stateKey)}]`;
    const result = await build({
      stdin: {
        contents: 'export { startGoogleSheetsIntakePoller } from "./googleSheetsIntakePoller";',
        resolveDir: import.meta.dirname,
      },
      bundle: true, write: false, platform: "node", format: "esm",
      plugins: [{
        name: "synthetic-intake-boundaries",
        setup(plugin) {
          const mocks: Record<string, string> = {
            "@replit/connectors-sdk": `export const ReplitConnectors = ${access}.connectors;`,
            "@workspace/db": `export const db = ${access}.db;
              export const intakeSubmissionsTable = "intakes";
              export const auditEventsTable = "audit";
              export const integrationAdaptersTable = "adapter";`,
            "./logger": `export const logger = ${access}.logger;`,
            "./portalInvitation": `export const createAndDeliverInvitation = ${access}.send;
              export const retryDueAutomaticInvitationDeliveries = ${access}.retry;`,
          };
          plugin.onResolve({ filter: /./ }, args =>
            args.path in mocks ? { path: args.path, namespace: "mock" } : undefined);
          plugin.onLoad({ filter: /./, namespace: "mock" }, args => ({
            contents: mocks[args.path], loader: "js",
          }));
        },
      }],
      banner: { js: `const setInterval = ${access}.setInterval;` },
    });
    const poller = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
    poller.startGoogleSheetsIntakePoller();
    await finished;
    const intake = inserted.find(row => row.table === "intakes")?.values;
    assert.equal(intake?.status, "submitted");
    assert.equal(intake?.applicantEmail, "executive@company.invalid");
    assert.equal(sent, 0);
    assert.equal(retried, 0);
    assert.equal(metadata?.automaticInvitations, false);
    assert.equal(metadata?.imported, 1);
  } finally {
    if (timer) clearInterval(timer);
    delete globals[stateKey];
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    });
  }
});
