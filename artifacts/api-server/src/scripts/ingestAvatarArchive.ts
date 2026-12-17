import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  avatarAgentsTable,
  avatarAssetsTable,
  avatarRoster,
  db,
  pool,
  runDatabaseMigrations,
} from "@workspace/db";
import { ObjectStorageService } from "../lib/objectStorage";

const execFileAsync = promisify(execFile);
const objects = new ObjectStorageService();
const titleByIdentity = new Map<string, string>(avatarRoster.map(([identity, title]) => [identity, title]));

type ManagedCategory = "action_package" | "blueprint" | "orientation";
type ManagedDescriptor = {
  category: ManagedCategory;
  variant: string;
  key: string;
};

function managedDescriptor(fileName: string): ManagedDescriptor | null {
  const normalized = fileName.toLowerCase().replace(/[_-]+/g, " ");
  const extension = path.extname(fileName).toLowerCase();
  if (extension === ".docx" && normalized.includes("action package")) {
    return { category: "action_package", variant: "primary", key: "action_package:primary" };
  }
  if (extension === ".docx" && (normalized.includes("blue print") || normalized.includes("blueprint"))) {
    const variant = normalized.includes("sustainability")
      ? "sustainability"
      : normalized.includes("spiritual health")
        ? "spiritual-health"
        : "primary";
    return { category: "blueprint", variant, key: `blueprint:${variant}` };
  }
  if (extension === ".mp4" && normalized.includes("orientation")) {
    const variant = normalized.includes("16x9")
      ? "landscape"
      : normalized.includes("9x16")
        ? "portrait"
        : "primary";
    return { category: "orientation", variant, key: `orientation:${variant}` };
  }
  return null;
}

function mediaType(fileName: string): "video/mp4" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document" {
  if (path.extname(fileName).toLowerCase() === ".mp4") return "video/mp4";
  return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
}

async function hashFile(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

async function preflightArchive(archivePath: string): Promise<void> {
  const archiveStats = await stat(archivePath);
  if (archiveStats.size > 512 * 1024 * 1024) throw new Error("Avatar archive exceeds the 512 MB compressed limit");

  const [{ stdout: nameOutput }, { stdout: listingOutput }] = await Promise.all([
    execFileAsync("unzip", ["-Z1", archivePath], { maxBuffer: 4 * 1024 * 1024 }),
    execFileAsync("unzip", ["-l", archivePath], { maxBuffer: 4 * 1024 * 1024 }),
  ]);
  const names = nameOutput.split(/\r?\n/).filter(Boolean);
  if (names.length > 500) throw new Error("Avatar archive exceeds the 500-entry limit");
  for (const name of names) {
    const segments = name.replace(/\\/g, "/").split("/");
    if (name.startsWith("/") || name.includes("\\") || segments.includes("..")) {
      throw new Error(`Avatar archive contains an unsafe path: ${name}`);
    }
  }

  const sizes = listingOutput
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*(\d+)\s+\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}\s+/)?.[1])
    .filter((value): value is string => Boolean(value))
    .map(Number);
  if (sizes.some((size) => size > 64 * 1024 * 1024)) throw new Error("Avatar archive contains a file larger than 64 MB");
  if (sizes.reduce((total, size) => total + size, 0) > 1024 * 1024 * 1024) {
    throw new Error("Avatar archive exceeds the 1 GB expanded-size limit");
  }
}

async function validateSourceFile(filePath: string, contentType: string): Promise<void> {
  const { stdout: detectedOutput } = await execFileAsync("file", ["--brief", "--mime-type", filePath]);
  const detected = detectedOutput.trim();
  if (contentType === "video/mp4") {
    if (detected !== "video/mp4") throw new Error(`File inspection rejected ${path.basename(filePath)} as ${detected}`);
    return;
  }

  await execFileAsync("unzip", ["-tqq", filePath]);
  const { stdout } = await execFileAsync("unzip", ["-Z1", filePath], { maxBuffer: 1024 * 1024 });
  const entries = new Set(stdout.split(/\r?\n/));
  if (!entries.has("[Content_Types].xml") || !entries.has("word/document.xml")) {
    throw new Error(`DOCX structure validation failed for ${path.basename(filePath)}`);
  }
}

async function ingestFile(
  avatarAgentId: string,
  identity: string,
  archiveName: string,
  filePath: string,
  descriptor: ManagedDescriptor,
): Promise<"created" | "updated" | "unchanged"> {
  const fileName = path.basename(filePath);
  const body = await readFile(filePath);
  const checksumSha256 = createHash("sha256").update(body).digest("hex");
  const contentType = mediaType(fileName);
  await validateSourceFile(filePath, contentType);

  let existing = await db.select().from(avatarAssetsTable).where(and(
    eq(avatarAssetsTable.avatarAgentId, avatarAgentId),
    eq(avatarAssetsTable.assetKey, descriptor.key),
  )).orderBy(desc(avatarAssetsTable.version));

  for (const pending of existing.filter((asset) => asset.status === "pending")) {
    if (pending.objectPath) await objects.deletePrivateFile(pending.objectPath);
    await db.delete(avatarAssetsTable).where(eq(avatarAssetsTable.id, pending.id));
  }
  existing = existing.filter((asset) => asset.status !== "pending");

  const unchanged = existing.find((asset) =>
    asset.status === "active" &&
    asset.checksumSha256 === checksumSha256 &&
    asset.objectPath &&
    Number(asset.sizeBytes) === body.length,
  );
  if (
    unchanged?.objectPath &&
    await objects.verifyPrivateManagedAsset(unchanged.objectPath, {
      contentType,
      sizeBytes: body.length,
      checksumSha256,
    })
  ) return "unchanged";

  const objectPath = `/objects/uploads/${randomUUID()}`;
  const [pendingAsset] = await db.insert(avatarAssetsTable).values({
    avatarAgentId,
    fileName,
    mediaType: contentType,
    objectPath,
    sizeBytes: String(body.length),
    checksumSha256,
    assetKey: descriptor.key,
    version: (existing[0]?.version ?? 0) + 1,
    status: "pending",
    metadata: {
      category: descriptor.category,
      variant: descriptor.variant,
      managedBy: "avatar_archive_import",
      sourceArchiveName: archiveName,
      sourceRelativePath: `${identity}/${fileName}`,
      validation: "file_magic_container_structure_size_and_signature",
    },
  }).returning();

  try {
    await objects.uploadPrivateFileOnce(objectPath, body, contentType);
    const verified = await objects.verifyPrivateManagedAsset(objectPath, {
      contentType,
      sizeBytes: body.length,
      checksumSha256,
    });
    if (!verified) throw new Error(`Stored object validation failed for ${identity}/${fileName}`);

    await db.transaction(async (tx) => {
      const active = existing.filter((asset) => asset.status === "active");
      for (const asset of active) {
        await tx.update(avatarAssetsTable).set({
          status: "superseded",
          supersededAt: new Date(),
        }).where(eq(avatarAssetsTable.id, asset.id));
      }
      await tx.update(avatarAssetsTable).set({
        status: "active",
      }).where(eq(avatarAssetsTable.id, pendingAsset.id));
    });
  } catch (error) {
    await objects.deletePrivateFile(objectPath);
    await db.delete(avatarAssetsTable).where(eq(avatarAssetsTable.id, pendingAsset.id));
    throw error;
  }

  return existing.length > 0 ? "updated" : "created";
}

async function main(): Promise<void> {
  const archiveArgument = process.argv.slice(2).find((argument) => argument !== "--");
  if (!archiveArgument) throw new Error("Usage: ingestAvatarArchive <path-to-avatar-archive.zip>");

  const archiveCandidates = [
    path.resolve(archiveArgument),
    path.resolve(process.cwd(), "../..", archiveArgument),
  ];
  let archivePath: string | null = null;
  for (const candidate of archiveCandidates) {
    try {
      if ((await stat(candidate)).isFile()) {
        archivePath = candidate;
        break;
      }
    } catch {
      // Try the next workspace-relative candidate.
    }
  }
  if (!archivePath) throw new Error("Avatar source archive was not found");
  if (path.extname(archivePath).toLowerCase() !== ".zip") throw new Error("Avatar source archive must be a ZIP file");

  const migrationsFolder = process.cwd().endsWith(path.join("artifacts", "api-server"))
    ? path.resolve(process.cwd(), "../../lib/db/migrations")
    : path.resolve(process.cwd(), "lib/db/migrations");
  await runDatabaseMigrations(migrationsFolder);
  await preflightArchive(archivePath);
  const archiveChecksumSha256 = await hashFile(archivePath);
  await db.execute(sql`select pg_advisory_lock(hashtext('hchc_avatar_archive_import'))`);
  let extractionRoot: string | null = null;
  const counters = { created: 0, updated: 0, unchanged: 0, skipped: 0, retired: 0, avatars: 0 };

  try {
    extractionRoot = await mkdtemp(path.join(tmpdir(), "hchc-avatar-import-"));
    await execFileAsync("unzip", ["-q", archivePath, "-d", extractionRoot], { maxBuffer: 1024 * 1024 });
    const roots = await readdir(extractionRoot, { withFileTypes: true });
    const archiveRoot = roots.length === 1 && roots[0]?.isDirectory()
      ? path.join(extractionRoot, roots[0].name)
      : extractionRoot;
    const avatarFolders = (await readdir(archiveRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const folder of avatarFolders) {
      const identity = folder.name;
      const folderPath = path.join(archiveRoot, identity);
      const entries = (await readdir(folderPath, { withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .sort((a, b) => a.name.localeCompare(b.name));
      const managedEntries = entries
        .map((entry) => ({ entry, descriptor: managedDescriptor(entry.name) }))
        .filter((item): item is { entry: typeof entries[number]; descriptor: ManagedDescriptor } => item.descriptor !== null);
      counters.skipped += entries.length - managedEntries.length;

      const categories = new Set(managedEntries.map(({ descriptor }) => descriptor.category));
      if (managedEntries.length === 0) throw new Error(`${identity} does not contain any managed Avatar assets`);
      const seenKeys = new Set<string>();

      const title = titleByIdentity.get(identity) ?? identity;
      const [existingAgent] = await db.select().from(avatarAgentsTable).where(eq(avatarAgentsTable.identity, identity));
      const [agent] = existingAgent
        ? await db.update(avatarAgentsTable).set({
            title,
            sourceMetadata: {
              ...existingAgent.sourceMetadata,
              sourceFilename: path.basename(archivePath),
              folder: identity,
              archivedFileCount: entries.length,
            },
          }).where(eq(avatarAgentsTable.id, existingAgent.id)).returning()
        : await db.insert(avatarAgentsTable).values({
            identity,
            title,
            sourceMetadata: {
              sourceFilename: path.basename(archivePath),
              folder: identity,
              archivedFileCount: entries.length,
            },
          }).returning();

      for (const { entry, descriptor } of managedEntries) {
        if (seenKeys.has(descriptor.key)) {
          throw new Error(`${identity} has more than one source file for logical slot ${descriptor.key}`);
        }
        seenKeys.add(descriptor.key);
        const result = await ingestFile(agent.id, identity, path.basename(archivePath), path.join(folderPath, entry.name), descriptor);
        counters[result] += 1;
      }

      const activeAssets = await db.select().from(avatarAssetsTable).where(and(
        eq(avatarAssetsTable.avatarAgentId, agent.id),
        eq(avatarAssetsTable.status, "active"),
      ));
      for (const activeAsset of activeAssets) {
        const managedByArchiveImporter =
          activeAsset.metadata.managedBy === "avatar_archive_import" ||
          typeof activeAsset.metadata.sourceArchiveName === "string";
        if (managedByArchiveImporter && activeAsset.assetKey && !seenKeys.has(activeAsset.assetKey)) {
          await db.update(avatarAssetsTable).set({
            status: "superseded",
            supersededAt: new Date(),
          }).where(eq(avatarAssetsTable.id, activeAsset.id));
          counters.retired += 1;
        }
      }

      const [activeAssetCount] = await db.select({ count: sql<number>`count(*)::int` }).from(avatarAssetsTable).where(and(
        eq(avatarAssetsTable.avatarAgentId, agent.id),
        eq(avatarAssetsTable.status, "active"),
      ));
      await db.update(avatarAgentsTable).set({
        sourceMetadata: {
          ...agent.sourceMetadata,
          sourceFilename: path.basename(archivePath),
          folder: identity,
          archivedFileCount: entries.length,
          archiveChecksumSha256,
          managedCategories: [...categories].sort(),
          expectedManagedAssetKeys: [...seenKeys].sort(),
          managedAssetCount: activeAssetCount?.count ?? 0,
          archiveStatus: "ingested",
          packageVersionPolicy: "logical-slot-and-variant keyed; unchanged checksums reused; changed content increments version and supersedes prior active asset",
        },
      }).where(eq(avatarAgentsTable.id, agent.id));
      counters.avatars += 1;
    }

    console.log(JSON.stringify(counters));
  } finally {
    try {
      if (extractionRoot) {
        await execFileAsync("chmod", ["-R", "u+w", extractionRoot]);
        await rm(extractionRoot, { recursive: true, force: true });
      }
    } finally {
      await db.execute(sql`select pg_advisory_unlock(hashtext('hchc_avatar_archive_import'))`);
    }
  }
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });