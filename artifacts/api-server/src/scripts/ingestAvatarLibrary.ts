import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { eq } from "drizzle-orm";
import { avatarAgentsTable, avatarAssetsTable, avatarRoster, db, pool } from "@workspace/db";
import { ObjectStorageService } from "../lib/objectStorage";

const archivePath = path.resolve(process.argv[2] ?? "attached_assets/A_1787860066112.zip");
const objects = new ObjectStorageService();
const roster = new Map<string, string>(avatarRoster.map(([identity, title]) => [identity, title]));
const maxAssetBytes = 25 * 1024 * 1024;
const expectedManagedAssetCount = avatarRoster.reduce((total, [, , count]) => total + count, 0);

function mediaTypeFor(fileName: string): string | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return null;
}

function validSignature(bytes: Buffer, mediaType: string): boolean {
  if (mediaType === "video/mp4") return bytes.length >= 12 && bytes.subarray(4, 8).toString("ascii") === "ftyp";
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

function safeDisplayName(value: string): string {
  return path.basename(value).normalize("NFKC").replace(/[\u0000-\u001f\u007f"\\]/g, "_").slice(0, 255);
}

const archiveEntries = execFileSync("unzip", ["-Z1", archivePath], {
  encoding: "utf8",
  maxBuffer: 1024 * 1024,
}).split(/\r?\n/).filter(Boolean);

let managedAssets = 0;
let uploadedAssets = 0;
let skippedAssets = 0;
const identities = new Set<string>();

for (const entry of archiveEntries) {
  if (entry.endsWith("/")) continue;
  const match = /^A\/([^/]+)\/([^/]+)$/.exec(entry);
  if (!match || entry.includes("..") || entry.startsWith("/")) throw new Error(`Unsafe archive entry rejected: ${entry}`);
  const [, identity, rawFileName] = match;
  const title = roster.get(identity);
  if (!title) throw new Error(`Archive entry has an unknown Avatar identity: ${identity}`);

  const mediaType = mediaTypeFor(rawFileName);
  if (!mediaType) {
    skippedAssets += 1;
    continue;
  }

  const bytes = execFileSync("unzip", ["-p", archivePath, entry], {
    encoding: "buffer",
    maxBuffer: maxAssetBytes + 1,
  });
  if (bytes.length < 1 || bytes.length > maxAssetBytes || !validSignature(bytes, mediaType)) {
    throw new Error(`Archive media validation failed for ${identity}/${safeDisplayName(rawFileName)}`);
  }

  const checksumSha256 = createHash("sha256").update(bytes).digest("hex");
  const objectPath = `/objects/uploads/${checksumSha256}`;
  const existingObject = await objects.getPrivateFile(objectPath);
  if (!existingObject) {
    await objects.uploadPrivateFileOnce(objectPath, bytes, mediaType);
    uploadedAssets += 1;
  }

  const [agent] = await db.select().from(avatarAgentsTable).where(eq(avatarAgentsTable.identity, identity)).limit(1);
  if (!agent) throw new Error(`Avatar catalog row is missing for ${identity}`);

  const fileName = safeDisplayName(rawFileName);
  await db.insert(avatarAssetsTable).values({
    avatarAgentId: agent.id,
    fileName,
    mediaType,
    objectPath,
    sizeBytes: String(bytes.length),
    checksumSha256,
    metadata: {
      category: mediaType === "video/mp4" ? "video" : "document",
      managed: true,
    },
  }).onConflictDoUpdate({
    target: avatarAssetsTable.objectPath,
    set: {
      avatarAgentId: agent.id,
      fileName,
      mediaType,
      sizeBytes: String(bytes.length),
      checksumSha256,
      metadata: {
        category: mediaType === "video/mp4" ? "video" : "document",
        managed: true,
      },
    },
  });

  identities.add(identity);
  managedAssets += 1;
}

if (identities.size !== avatarRoster.length || managedAssets !== expectedManagedAssetCount) {
  throw new Error(`Avatar manifest mismatch: ${identities.size} identities and ${managedAssets} assets`);
}

console.log(JSON.stringify({
  archive: path.basename(archivePath),
  identities: identities.size,
  managedAssets,
  uploadedAssets,
  skippedAssets,
}));

await pool.end();