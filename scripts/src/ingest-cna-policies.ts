/**
 * One-time, rerunnable ingestion of supplied CNA PDFs. Requires an existing
 * active admin email in POLICY_PUBLISHER_EMAIL and App Storage configuration.
 * It never replaces an object or policy version.
 */
import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { db, portalUsersTable, signablePoliciesTable, signablePolicyVersionsTable } from "@workspace/db";
import { Storage } from "@google-cloud/storage";

const sidecar = "http://127.0.0.1:1106";
const storage = new Storage({ credentials: { audience: "replit", subject_token_type: "access_token", token_url: `${sidecar}/token`, type: "external_account", credential_source: { url: `${sidecar}/credential`, format: { type: "json", subject_token_field_name: "access_token" } }, universe_domain: "googleapis.com" }, projectId: "" });
function policyFile(path: string) {
  const privateDir = process.env.PRIVATE_OBJECT_DIR;
  if (!privateDir) throw new Error("PRIVATE_OBJECT_DIR is not configured");
  const [bucket, ...prefix] = privateDir.replace(/^\//, "").split("/");
  return storage.bucket(bucket).file([...prefix, path.slice("/objects/".length)].join("/"));
}

const consentText = "I agree to use electronic records and signatures and acknowledge that I have reviewed this policy.";
const consentVersion = "v1";
const assetsDir = join(process.cwd(), "..", "attached_assets");

async function main() {
  const publisherEmail = process.env.POLICY_PUBLISHER_EMAIL?.trim().toLowerCase();
  if (!publisherEmail) throw new Error("POLICY_PUBLISHER_EMAIL must identify an existing active administrator");
  const [publisher] = await db.select().from(portalUsersTable).where(eq(portalUsersTable.verifiedEmail, publisherEmail)).limit(1);
  if (!publisher || publisher.role !== "admin" || publisher.status !== "active") throw new Error("POLICY_PUBLISHER_EMAIL is not an active administrator");
  const files = (await readdir(assetsDir))
    .filter((name) => /^(?:HCHC_CNA_|EODC_CAMPUS_OS_CNA-001_).+\.pdf$/i.test(name))
    .sort();
  if (!files.length) throw new Error("No supported CNA policy PDFs found in attached_assets");
  for (const fileName of files) {
    const bytes = await readFile(join(assetsDir, fileName));
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error(`${fileName} is not a PDF`);
    const contentSha256 = createHash("sha256").update(bytes).digest("hex");
    const baseName = fileName.replace(/_\d+\.pdf$/i, "");
    const slug = baseName
      .replace(/^HCHC_CNA_/i, "cna-")
      .replace(/^EODC_CAMPUS_OS_CNA-001_/i, "eodc-cna-")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const existing = await db.select().from(signablePolicyVersionsTable).where(eq(signablePolicyVersionsTable.contentSha256, contentSha256)).limit(1);
    if (existing[0]) { console.log(`Skipped ${fileName}: SHA-256 already ingested`); continue; }
    let [policy] = await db.select().from(signablePoliciesTable).where(eq(signablePoliciesTable.slug, slug)).limit(1);
    if (!policy) {
      const title = baseName
        .replace(/^HCHC_CNA_/i, "")
        .replace(/^EODC_CAMPUS_OS_CNA-001_/i, "")
        .replace(/[_.-]+/g, " ");
      [policy] = await db.insert(signablePoliciesTable).values({ slug, title }).returning();
    }
    const versions = await db.select().from(signablePolicyVersionsTable).where(eq(signablePolicyVersionsTable.policyId, policy.id));
    const objectPath = `/objects/policies/${randomUUID()}`;
    await policyFile(objectPath).save(bytes, { contentType: "application/pdf", resumable: false, preconditionOpts: { ifGenerationMatch: 0 } });
    try {
      await db.insert(signablePolicyVersionsTable).values({ policyId: policy.id, version: versions.length + 1, fileName, objectPath, contentSha256, sizeBytes: String(bytes.length), consentText, consentVersion, publishedByUserId: publisher.id });
      console.log(`Ingested ${fileName}`);
    } catch (error) {
      await policyFile(objectPath).delete({ ignoreNotFound: true }).catch(() => undefined);
      throw error;
    }
  }
}
main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });