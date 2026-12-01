import { Storage } from "@google-cloud/storage";
import { createHash } from "node:crypto";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { MAX_DOCUMENT_SIZE_BYTES, hasValidDocumentSignature, type DocumentContentType } from "./documentSecurity";

const sidecar = "http://127.0.0.1:1106";
const storage = new Storage({ credentials: { audience: "replit", subject_token_type: "access_token", token_url: `${sidecar}/token`, type: "external_account", credential_source: { url: `${sidecar}/credential`, format: { type: "json", subject_token_field_name: "access_token" } }, universe_domain: "googleapis.com" }, projectId: "" });

export class ObjectStorageService {
  private isPrivatePath(objectPath: string): boolean {
    return /^\/objects\/(?:uploads|policies|policy-signatures)\/[a-f0-9-]+$/i.test(objectPath);
  }
  private privateDir(): string {
    if (!process.env.PRIVATE_OBJECT_DIR) throw new Error("PRIVATE_OBJECT_DIR is not configured");
    return process.env.PRIVATE_OBJECT_DIR;
  }
  async getPrivateFile(objectPath: string) {
    if (!this.isPrivatePath(objectPath)) return null;
    const [bucket, ...prefix] = this.privateDir().replace(/^\//, "").split("/");
    const file = storage.bucket(bucket).file([...prefix, objectPath.slice("/objects/".length)].join("/"));
    const [exists] = await file.exists();
    return exists ? file : null;
  }

  async uploadPrivateFileOnce(
    objectPath: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    if (!this.isPrivatePath(objectPath)) {
      throw new Error("Invalid private object path");
    }
    const [bucket, ...prefix] = this.privateDir().replace(/^\//, "").split("/");
    const objectName = [...prefix, objectPath.slice("/objects/".length)].join("/");
    await storage.bucket(bucket).file(objectName).save(body, {
      contentType,
      resumable: false,
      preconditionOpts: { ifGenerationMatch: 0 },
    });
  }

  async deletePrivateFile(objectPath: string): Promise<void> {
    const file = await this.getPrivateFileHandle(objectPath);
    await file.delete({ ignoreNotFound: true });
  }
  /** Copies an already verified private object to an append-only policy path. */
  async copyPrivateFileOnce(sourcePath: string, targetPath: string): Promise<void> {
    const source = await this.getPrivateFileHandle(sourcePath);
    const target = await this.getPrivateFileHandle(targetPath);
    await source.copy(target, { preconditionOpts: { ifGenerationMatch: 0 } });
  }

  async uploadPrivateFileStreamOnce(
    objectPath: string,
    input: Readable,
    contentType: string,
  ): Promise<void> {
    const file = await this.getPrivateFileHandle(objectPath);
    let bytes = 0;
    const limiter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        bytes += chunk.length;
        if (bytes > MAX_DOCUMENT_SIZE_BYTES) {
          callback(new Error("Upload exceeds the maximum size"));
          return;
        }
        callback(null, chunk);
      },
    });
    try {
      await pipeline(input, limiter, file.createWriteStream({
        contentType,
        resumable: false,
        preconditionOpts: { ifGenerationMatch: 0 },
      }));
    } catch (error) {
      await file.delete({ ignoreNotFound: true }).catch(() => undefined);
      throw error;
    }
  }

  private async getPrivateFileHandle(objectPath: string) {
    if (!this.isPrivatePath(objectPath)) throw new Error("Invalid private object path");
    const [bucket, ...prefix] = this.privateDir().replace(/^\//, "").split("/");
    return storage.bucket(bucket).file([...prefix, objectPath.slice("/objects/".length)].join("/"));
  }

  async verifyPrivateUpload(
    objectPath: string,
    expected: { contentType: DocumentContentType; sizeBytes: number },
  ): Promise<{ contentSha256: string; validationCode: "type_signature_verified" } | null> {
    const file = await this.getPrivateFile(objectPath);
    if (!file) return null;

    const [metadata] = await file.getMetadata();
    const actualSize = Number(metadata.size);
    if (
      metadata.contentType !== expected.contentType ||
      !Number.isSafeInteger(actualSize) ||
      actualSize !== expected.sizeBytes ||
      actualSize < 1 ||
      actualSize > MAX_DOCUMENT_SIZE_BYTES
    ) {
      await file.delete({ ignoreNotFound: true });
      return null;
    }

    const hash = createHash("sha256");
    const headChunks: Buffer[] = [];
    const tailChunks: Buffer[] = [];
    let headBytes = 0;
    let tailBytes = 0;
    try {
      for await (const chunk of file.createReadStream()) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        hash.update(bytes);
        if (headBytes < 16) {
          const head = bytes.subarray(0, 16 - headBytes);
          headChunks.push(head);
          headBytes += head.length;
        }
        tailChunks.push(bytes);
        tailBytes += bytes.length;
        while (tailBytes > 1024 * 1024 && tailChunks.length > 1) {
          const removed = tailChunks.shift()!;
          tailBytes -= removed.length;
        }
      }
    } catch {
      await file.delete({ ignoreNotFound: true });
      return null;
    }
    const valid = hasValidDocumentSignature(expected.contentType, Buffer.concat(headChunks), Buffer.concat(tailChunks).subarray(-1024 * 1024));
    if (!valid) {
      await file.delete({ ignoreNotFound: true });
      return null;
    }
    return { contentSha256: hash.digest("hex"), validationCode: "type_signature_verified" };
  }

  async verifyPrivateManagedAsset(
    objectPath: string,
    expected: {
      contentType: "video/mp4" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      sizeBytes: number;
      checksumSha256: string;
    },
  ): Promise<boolean> {
    const file = await this.getPrivateFile(objectPath);
    if (!file) return false;
    const [metadata] = await file.getMetadata();
    const actualSize = Number(metadata.size);
    if (
      metadata.contentType !== expected.contentType
      || !Number.isSafeInteger(actualSize)
      || actualSize !== expected.sizeBytes
      || actualSize < 1
      || actualSize > 64 * 1024 * 1024
    ) {
      await file.delete({ ignoreNotFound: true });
      return false;
    }

    const hash = createHash("sha256");
    let header = Buffer.alloc(0);
    try {
      for await (const chunk of file.createReadStream()) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        hash.update(bytes);
        if (header.length < 12) header = Buffer.concat([header, bytes]).subarray(0, 12);
      }
    } catch {
      await file.delete({ ignoreNotFound: true });
      return false;
    }
    const hasValidSignature = expected.contentType === "video/mp4"
      ? header.length >= 12 && header.subarray(4, 8).toString("ascii") === "ftyp"
      : header.length >= 4 && header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04;
    const valid = hasValidSignature && hash.digest("hex") === expected.checksumSha256;
    if (!valid) await file.delete({ ignoreNotFound: true });
    return valid;
  }
}