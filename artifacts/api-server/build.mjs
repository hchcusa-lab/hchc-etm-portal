import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";
import esbuildPluginPino from "esbuild-plugin-pino";
import { cp, rm, writeFile } from "node:fs/promises";

// Plugins (e.g. 'esbuild-plugin-pino') may use `require` to resolve dependencies
globalThis.require = createRequire(import.meta.url);

const artifactDir = path.dirname(fileURLToPath(import.meta.url));
const avatarIdentities = new Set([
  "AALIYAH.MARCUS.CELA",
  "ADEAZE.CAAMO",
  "ADELE.IMANI.ESA",
  "ANGELLA.NAOMI.CHRO",
  "ARYONNA.JELANI.CIO",
  "BABATUNDE.COO",
  "CHEANA.YAA.CSuO",
  "DORCAS.AKILI.CYFO",
  "FAITH.OLUFEMI.CFO",
  "IMANI.KIKI.CCEO",
  "JAMILA.EKON.CHITO",
]);
const maxAvatarAssetBytes = 25 * 1024 * 1024;

function avatarMediaType(fileName) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return null;
}

function avatarAssetKey(fileName) {
  const normalized = fileName.toLowerCase().replace(/[_-]+/g, " ");
  const extension = path.extname(fileName).toLowerCase();
  if (extension === ".docx" && normalized.includes("action package")) return "action_package:primary";
  if (extension === ".docx" && (normalized.includes("blue print") || normalized.includes("blueprint"))) {
    const variant = normalized.includes("sustainability")
      ? "sustainability"
      : normalized.includes("spiritual health")
        ? "spiritual-health"
        : "primary";
    return `blueprint:${variant}`;
  }
  if (extension === ".mp4" && normalized.includes("orientation")) {
    const variant = normalized.includes("16x9")
      ? "landscape"
      : normalized.includes("9x16")
        ? "portrait"
        : "primary";
    return `orientation:${variant}`;
  }
  return null;
}

function hasValidAvatarSignature(bytes, mediaType) {
  if (mediaType === "video/mp4") {
    return bytes.length >= 12 && bytes.subarray(4, 8).toString("ascii") === "ftyp";
  }
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

async function writeAvatarAssetManifest(distDir) {
  const archivePath = path.resolve(artifactDir, "../../attached_assets/A_1787860066112.zip");
  const entries = execFileSync("unzip", ["-Z1", archivePath], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
  }).split(/\r?\n/).filter(Boolean);

  const manifest = [];
  for (const entry of entries) {
    if (entry.endsWith("/")) continue;
    const match = /^A\/([^/]+)\/([^/]+)$/.exec(entry);
    if (!match || entry.includes("..") || entry.startsWith("/")) {
      throw new Error(`Unsafe Avatar archive entry rejected: ${entry}`);
    }
    const [, identity, rawFileName] = match;
    if (!avatarIdentities.has(identity)) {
      throw new Error(`Unknown Avatar identity in archive: ${identity}`);
    }
    const mediaType = avatarMediaType(rawFileName);
    const assetKey = avatarAssetKey(rawFileName);
    if (!mediaType || !assetKey) continue;

    const bytes = execFileSync("unzip", ["-p", archivePath, entry], {
      encoding: "buffer",
      maxBuffer: maxAvatarAssetBytes + 1,
    });
    if (bytes.length < 1 || bytes.length > maxAvatarAssetBytes || !hasValidAvatarSignature(bytes, mediaType)) {
      throw new Error(`Avatar media validation failed for ${identity}/${rawFileName}`);
    }
    const checksumSha256 = createHash("sha256").update(bytes).digest("hex");
    manifest.push({
      identity,
      fileName: path.basename(rawFileName).normalize("NFKC").replace(/[\u0000-\u001f\u007f"\\]/g, "_").slice(0, 255),
      mediaType,
      objectPath: `/objects/uploads/${checksumSha256}`,
      sizeBytes: String(bytes.length),
      checksumSha256,
      assetKey,
    });
  }

  if (manifest.length !== 48 || new Set(manifest.map((asset) => asset.identity)).size !== avatarIdentities.size) {
    throw new Error(`Avatar manifest mismatch: ${manifest.length} assets`);
  }
  await writeFile(path.resolve(distDir, "avatar-assets.json"), JSON.stringify(manifest));
}

async function buildAll() {
  const distDir = path.resolve(artifactDir, "dist");
  await rm(distDir, { recursive: true, force: true });

  await esbuild({
    entryPoints: {
      index: path.resolve(artifactDir, "src/index.ts"),
      "scripts/ingestAvatarArchive": path.resolve(artifactDir, "src/scripts/ingestAvatarArchive.ts"),
    },
    platform: "node",
    bundle: true,
    format: "esm",
    outdir: distDir,
    outExtension: { ".js": ".mjs" },
    logLevel: "info",
    // Some packages may not be bundleable, so we externalize them, we can add more here as needed.
    // Some of the packages below may not be imported or installed, but we're adding them in case they are in the future.
    // Examples of unbundleable packages:
    // - uses native modules and loads them dynamically (e.g. sharp)
    // - use path traversal to read files (e.g. @google-cloud/secret-manager loads sibling .proto files)
    external: [
      "*.node",
      "sharp",
      "better-sqlite3",
      "sqlite3",
      "canvas",
      "bcrypt",
      "argon2",
      "fsevents",
      "re2",
      "farmhash",
      "xxhash-addon",
      "bufferutil",
      "utf-8-validate",
      "ssh2",
      "cpu-features",
      "dtrace-provider",
      "isolated-vm",
      "lightningcss",
      "pg-native",
      "oracledb",
      "mongodb-client-encryption",
      "nodemailer",
      "handlebars",
      "knex",
      "typeorm",
      "protobufjs",
      "onnxruntime-node",
      "@tensorflow/*",
      "@prisma/client",
      "@mikro-orm/*",
      "@grpc/*",
      "@swc/*",
      "@aws-sdk/*",
      "@azure/*",
      "@opentelemetry/*",
      "@google-cloud/*",
      "@google/*",
      "googleapis",
      "firebase-admin",
      "@parcel/watcher",
      "@sentry/profiling-node",
      "@tree-sitter/*",
      "aws-sdk",
      "classic-level",
      "dd-trace",
      "ffi-napi",
      "grpc",
      "hiredis",
      "kerberos",
      "leveldown",
      "miniflare",
      "mysql2",
      "newrelic",
      "odbc",
      "piscina",
      "realm",
      "ref-napi",
      "rocksdb",
      "sass-embedded",
      "sequelize",
      "serialport",
      "snappy",
      "tinypool",
      "usb",
      "workerd",
      "wrangler",
      "zeromq",
      "zeromq-prebuilt",
      "playwright",
      "puppeteer",
      "puppeteer-core",
      "electron",
    ],
    sourcemap: "linked",
    plugins: [
      // pino relies on workers to handle logging, instead of externalizing it we use a plugin to handle it
      esbuildPluginPino({ transports: ["pino-pretty"] })
    ],
    // Make sure packages that are cjs only (e.g. express) but are bundled continue to work in our esm output file
    banner: {
      js: `import { createRequire as __bannerCrReq } from 'node:module';
import __bannerPath from 'node:path';
import __bannerUrl from 'node:url';

globalThis.require = __bannerCrReq(import.meta.url);
globalThis.__filename = __bannerUrl.fileURLToPath(import.meta.url);
globalThis.__dirname = __bannerPath.dirname(globalThis.__filename);
    `,
    },
  });

  await cp(
    path.resolve(artifactDir, "../../lib/db/migrations"),
    path.resolve(distDir, "migrations"),
    { recursive: true },
  );
  if (process.argv.includes("--refresh-avatar-manifest")) {
    await writeAvatarAssetManifest(artifactDir);
  }
  await cp(
    path.resolve(artifactDir, "avatar-assets.json"),
    path.resolve(distDir, "avatar-assets.json"),
  );
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
