import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, eq, gt, inArray, lt, or, sql } from "drizzle-orm";
import { Router, type IRouter, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { DownloadPolicyPdfParams, RequestUploadUrlBody, RequestUploadUrlResponse, ServePolicyPdfParams, ServePrivateDocumentParams } from "@workspace/api-zod";
import { auditEventsTable, db, documentUploadGrantsTable, documentsTable, signablePoliciesTable, signablePolicyVersionsTable, type PortalUser } from "@workspace/db";
import { MAX_DOCUMENT_SIZE_BYTES, mayDownloadDocument, uploadGrantMatches, validateDocumentMetadata } from "../lib/documentSecurity";
import { ObjectStorageService } from "../lib/objectStorage";
import { logger } from "../lib/logger";
import { requirePortalUser } from "./portal";
import { assignedPolicy, signedPolicy } from "../lib/policyAssignments";

type PortalRequest = Request & { portalUser?: PortalUser };

const router: IRouter = Router();
const objects = new ObjectStorageService();
const uploadLifetimeMs = 15 * 60 * 1000;
const cleanupIntervalMs = 15 * 60 * 1000;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type UploadGrantToken = {
  grantId: string;
  portalUserId: string;
  expiresAt: number;
};

function uploadSecret(): string {
  if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET is not configured");
  return process.env.SESSION_SECRET;
}

function createUploadGrantToken(payload: UploadGrantToken): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", uploadSecret()).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

function readUploadGrantToken(token: unknown): UploadGrantToken | null {
  if (typeof token !== "string") return null;
  const [encoded, signature, extra] = token.split(".");
  if (!encoded || !signature || extra) return null;
  const expected = createHmac("sha256", uploadSecret()).update(encoded).digest();
  const supplied = Buffer.from(signature, "base64url");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<UploadGrantToken>;
    if (!uuidPattern.test(parsed.grantId ?? "") || !uuidPattern.test(parsed.portalUserId ?? "") || typeof parsed.expiresAt !== "number") return null;
    return parsed as UploadGrantToken;
  } catch {
    return null;
  }
}

async function audit(actorUserId: string, action: string, entityId: string, metadata: Record<string, unknown> = {}): Promise<void> {
  await db.insert(auditEventsTable).values({ actorUserId, action, entityType: "document", entityId, metadata });
}

async function cleanupExpiredDocumentUploads(): Promise<void> {
  const expired = await db.select({
    id: documentUploadGrantsTable.id,
    objectPath: documentUploadGrantsTable.objectPath,
  }).from(documentUploadGrantsTable)
    .where(and(
      lt(documentUploadGrantsTable.expiresAt, new Date()),
      inArray(documentUploadGrantsTable.status, ["pending", "uploading", "uploaded", "failed", "expired"]),
    ))
    .limit(50);
  let cleaned = 0;
  for (const grant of expired) {
    try {
      const [claimed] = await db.update(documentUploadGrantsTable)
        .set({ status: "expired" })
        .where(and(
          eq(documentUploadGrantsTable.id, grant.id),
          lt(documentUploadGrantsTable.expiresAt, new Date()),
          inArray(documentUploadGrantsTable.status, ["pending", "uploading", "uploaded", "failed", "expired"]),
        ))
        .returning({ objectPath: documentUploadGrantsTable.objectPath });
      if (!claimed) continue;
      await objects.deletePrivateFile(claimed.objectPath);
      cleaned += 1;
    } catch (error) {
      logger.warn({ grantId: grant.id, errorName: error instanceof Error ? error.name : "UnknownError" }, "Expired private upload cleanup failed");
    }
  }
  if (cleaned > 0) logger.info({ cleaned }, "Expired private uploads cleaned");
}

export function startDocumentUploadCleanup(): void {
  void cleanupExpiredDocumentUploads().catch((error) => {
    logger.warn({ errorName: error instanceof Error ? error.name : "UnknownError" }, "Initial private upload cleanup failed");
  });
  const timer = setInterval(() => {
    void cleanupExpiredDocumentUploads().catch((error) => {
      logger.warn({ errorName: error instanceof Error ? error.name : "UnknownError" }, "Scheduled private upload cleanup failed");
    });
  }, cleanupIntervalMs);
  timer.unref();
}

const uploadGrantLimit = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: PortalRequest) => req.portalUser!.id,
});

router.post("/storage/uploads/request-url", requirePortalUser, uploadGrantLimit, async (req: PortalRequest, res): Promise<void> => {
  const body = RequestUploadUrlBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Unsupported file metadata" });
    return;
  }
  const metadata = validateDocumentMetadata(body.data);
  if (!metadata) {
    res.status(400).json({ error: "Use a supported file extension and matching content type, up to 50 MB" });
    return;
  }
  try {
    const grantId = randomUUID();
    const objectPath = `/objects/uploads/${randomUUID()}`;
    const expiresAt = new Date(Date.now() + uploadLifetimeMs);
    await db.insert(documentUploadGrantsTable).values({
      id: grantId,
      ownerUserId: req.portalUser!.id,
      objectPath,
      fileName: metadata.fileName,
      contentType: metadata.contentType,
      sizeBytes: String(metadata.sizeBytes),
      expiresAt,
    });
    const uploadToken = createUploadGrantToken({
      grantId,
      portalUserId: req.portalUser!.id,
      expiresAt: expiresAt.getTime(),
    });
    await audit(req.portalUser!.id, "document_upload_authorized", grantId, {
      contentType: metadata.contentType,
      sizeBytes: metadata.sizeBytes,
    });
    res.json(RequestUploadUrlResponse.parse({
      uploadURL: "/api/storage/uploads",
      uploadToken,
      uploadId: grantId,
      expiresAt,
    }));
  } catch (error) {
    req.log.error({ errorName: error instanceof Error ? error.name : "UnknownError" }, "Object storage upload grant failed");
    res.status(503).json({ error: "Upload storage is unavailable" });
  }
});

router.put(
  "/storage/uploads",
  requirePortalUser,
  rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }),
  async (req: PortalRequest, res): Promise<void> => {
    const token = readUploadGrantToken(req.get("x-upload-token"));
    const contentType = req.get("content-type")?.split(";")[0]?.trim();
    const contentLength = Number(req.get("content-length"));
    if (
      !token
      || token.expiresAt < Date.now()
      || token.portalUserId !== req.portalUser!.id
      || !Number.isSafeInteger(contentLength)
      || contentLength < 1
      || contentLength > MAX_DOCUMENT_SIZE_BYTES
    ) {
      res.status(400).json({ error: "Upload did not match its authorization" });
      return;
    }

    const [grant] = await db.select().from(documentUploadGrantsTable)
      .where(and(eq(documentUploadGrantsTable.id, token.grantId), eq(documentUploadGrantsTable.ownerUserId, req.portalUser!.id)))
      .limit(1);
    if (!grant || !uploadGrantMatches({
      tokenOwnerUserId: token.portalUserId,
      tokenExpiresAt: token.expiresAt,
      grantOwnerUserId: grant.ownerUserId,
      grantExpiresAt: grant.expiresAt,
      grantStatus: grant.status,
      grantContentType: grant.contentType,
      grantSizeBytes: Number(grant.sizeBytes),
      requestUserId: req.portalUser!.id,
      requestContentType: contentType,
      requestSizeBytes: contentLength,
      now: Date.now(),
    })) {
      res.status(409).json({ error: "Upload authorization has expired or was already used" });
      return;
    }

    const [reserved] = await db.update(documentUploadGrantsTable)
      .set({ status: "uploading" })
      .where(and(
        eq(documentUploadGrantsTable.id, grant.id),
        eq(documentUploadGrantsTable.status, "pending"),
        gt(documentUploadGrantsTable.expiresAt, new Date()),
      ))
      .returning();
    if (!reserved) {
      res.status(409).json({ error: "Upload authorization has already been used" });
      return;
    }

    req.setTimeout(10 * 60 * 1000);
    try {
      await objects.uploadPrivateFileStreamOnce(grant.objectPath, req, grant.contentType);
      const verification = await objects.verifyPrivateUpload(grant.objectPath, {
        contentType: grant.contentType as Parameters<ObjectStorageService["verifyPrivateUpload"]>[1]["contentType"],
        sizeBytes: Number(grant.sizeBytes),
      });
      if (!verification) {
        await db.update(documentUploadGrantsTable).set({ status: "failed", validationCode: "signature_mismatch" })
          .where(eq(documentUploadGrantsTable.id, grant.id));
        await audit(req.portalUser!.id, "document_upload_validation_failed", grant.id, { reason: "signature_mismatch" });
        res.status(400).json({ error: "The file contents did not match the declared file type" });
        return;
      }
      const [uploaded] = await db.update(documentUploadGrantsTable).set({
        status: "uploaded",
        uploadedAt: new Date(),
        contentSha256: verification.contentSha256,
        validationCode: verification.validationCode,
      }).where(and(
        eq(documentUploadGrantsTable.id, grant.id),
        eq(documentUploadGrantsTable.status, "uploading"),
        gt(documentUploadGrantsTable.expiresAt, new Date()),
      )).returning({ id: documentUploadGrantsTable.id });
      if (!uploaded) {
        await db.update(documentUploadGrantsTable).set({ status: "expired", validationCode: "grant_expired" })
          .where(and(eq(documentUploadGrantsTable.id, grant.id), eq(documentUploadGrantsTable.status, "uploading")));
        await objects.deletePrivateFile(grant.objectPath);
        await audit(req.portalUser!.id, "document_upload_expired", grant.id);
        res.status(409).json({ error: "Upload authorization expired before the upload completed" });
        return;
      }
      await audit(req.portalUser!.id, "document_upload_received", grant.id, {
        contentType: grant.contentType,
        sizeBytes: Number(grant.sizeBytes),
      });
      res.sendStatus(204);
    } catch (error) {
      await db.update(documentUploadGrantsTable).set({ status: "failed", validationCode: "storage_rejected" })
        .where(eq(documentUploadGrantsTable.id, grant.id));
      await audit(req.portalUser!.id, "document_upload_validation_failed", grant.id, { reason: "storage_rejected" });
      req.log.warn({ grantId: grant.id, errorName: error instanceof Error ? error.name : "UnknownError" }, "Private upload rejected");
      res.status(409).json({ error: "Upload was rejected; request a new upload authorization" });
    }
  },
);

router.get("/storage/documents/:id", requirePortalUser, async (req: PortalRequest, res: Response): Promise<void> => {
  const params = ServePrivateDocumentParams.safeParse(req.params);
  if (!params.success) {
    res.status(404).json({ error: "Document not found" });
    return;
  }
  const [document] = await db.select().from(documentsTable).where(eq(documentsTable.id, params.data.id)).limit(1);
  const isAdmin = req.portalUser!.role === "admin";
  const mayDownload = document && mayDownloadDocument({
    role: req.portalUser!.role,
    userId: req.portalUser!.id,
    ownerUserId: document.ownerUserId,
    status: document.status,
  });
  if (!mayDownload || !document) {
    if (document) await audit(req.portalUser!.id, "document_access_denied", document.id, { status: document.status });
    res.status(404).json({ error: "Document not found" });
    return;
  }
  try {
    const file = await objects.getPrivateFile(document.objectPath);
    if (!file) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    const [metadata] = await file.getMetadata();
    res.setHeader("Content-Type", document.contentType);
    res.setHeader("Content-Length", String(metadata.size ?? document.sizeBytes));
    res.setHeader("Content-Disposition", `attachment; filename="${document.fileName.replace(/[\r\n"]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(document.fileName)}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    await audit(req.portalUser!.id, isAdmin && document.status === "quarantined" ? "document_review_accessed" : "document_downloaded", document.id);
    file.createReadStream().pipe(res);
  } catch (error) {
    req.log.error({ documentId: document.id, errorName: error instanceof Error ? error.name : "UnknownError" }, "Private document serving failed");
    if (!res.headersSent) res.status(503).json({ error: "Document storage is unavailable" });
  }
});
router.get("/storage/policies/:versionId", requirePortalUser, async (req: PortalRequest, res: Response): Promise<void> => {
  const params = ServePolicyPdfParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Policy not found" }); return; }
  const [row] = await db.select({ version: signablePolicyVersionsTable, policy: signablePoliciesTable })
    .from(signablePolicyVersionsTable).innerJoin(signablePoliciesTable, eq(signablePoliciesTable.id, signablePolicyVersionsTable.policyId))
    .where(eq(signablePolicyVersionsTable.id, params.data.versionId)).limit(1);
  if (!row) { res.status(404).json({ error: "Policy not found" }); return; }
  if (req.portalUser!.role !== "admin") {
    const [allowed] = await db.select({ id: signablePolicyVersionsTable.id }).from(signablePolicyVersionsTable)
      .where(and(eq(signablePolicyVersionsTable.id, row.version.id), or(
        row.policy.active ? assignedPolicy(sql`${signablePolicyVersionsTable.id}`, req.portalUser!.id) : sql`false`,
        signedPolicy(sql`${signablePolicyVersionsTable.id}`, req.portalUser!.id),
      )));
    if (!allowed) { res.status(404).json({ error: "Policy not found" }); return; }
  }
  try {
    const file = await objects.getPrivateFile(row.version.objectPath);
    if (!file) { res.status(404).json({ error: "Policy not found" }); return; }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${row.version.fileName.replace(/[\r\n"]/g, "_")}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    await audit(req.portalUser!.id, "policy_viewed", row.version.id, { contentSha256: row.version.contentSha256 });
    file.createReadStream().pipe(res);
  } catch {
    if (!res.headersSent) res.status(503).json({ error: "Policy storage is unavailable" });
  }
});
router.get("/storage/policies/:versionId/download", requirePortalUser, async (req: PortalRequest, res: Response): Promise<void> => {
  const params = DownloadPolicyPdfParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Policy not found" }); return; }
  const [row] = await db.select({ version: signablePolicyVersionsTable, policy: signablePoliciesTable })
    .from(signablePolicyVersionsTable).innerJoin(signablePoliciesTable, eq(signablePoliciesTable.id, signablePolicyVersionsTable.policyId))
    .where(eq(signablePolicyVersionsTable.id, params.data.versionId)).limit(1);
  if (!row) { res.status(404).json({ error: "Policy not found" }); return; }
  if (req.portalUser!.role !== "admin") {
    const [allowed] = await db.select({ id: signablePolicyVersionsTable.id }).from(signablePolicyVersionsTable)
      .where(and(eq(signablePolicyVersionsTable.id, row.version.id), or(
        row.policy.active ? assignedPolicy(sql`${signablePolicyVersionsTable.id}`, req.portalUser!.id) : sql`false`,
        signedPolicy(sql`${signablePolicyVersionsTable.id}`, req.portalUser!.id),
      )));
    if (!allowed) { res.status(404).json({ error: "Policy not found" }); return; }
  }
  try {
    const file = await objects.getPrivateFile(row.version.objectPath);
    if (!file) { res.status(404).json({ error: "Policy not found" }); return; }
    const safeName = row.version.fileName.replace(/[\r\n"]/g, "_");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(row.version.fileName)}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    await audit(req.portalUser!.id, "policy_downloaded", row.version.id, { contentSha256: row.version.contentSha256 });
    file.createReadStream().pipe(res);
  } catch {
    if (!res.headersSent) res.status(503).json({ error: "Policy storage is unavailable" });
  }
});

export default router;