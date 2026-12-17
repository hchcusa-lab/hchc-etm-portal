export const MAX_DOCUMENT_SIZE_BYTES = 50 * 1024 * 1024;

export const DOCUMENT_CONTENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "video/mp4",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

export type DocumentContentType = typeof DOCUMENT_CONTENT_TYPES[number];

const extensions: Record<DocumentContentType, string[]> = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "video/mp4": [".mp4"],
  "application/msword": [".doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.ms-excel": [".xls"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
};

export function isDocumentContentType(value: string): value is DocumentContentType {
  return (DOCUMENT_CONTENT_TYPES as readonly string[]).includes(value);
}

export function sanitizeDocumentFileName(value: string): string {
  const trimmed = value.trim().replace(/[\u0000-\u001f\u007f]/g, "").replace(/[\\/]+/g, "_");
  return trimmed.replace(/\s+/g, " ").slice(0, 255);
}

export function validateDocumentMetadata(input: {
  name: string;
  size: number;
  contentType: string;
}): { fileName: string; contentType: DocumentContentType; sizeBytes: number } | null {
  const fileName = sanitizeDocumentFileName(input.name);
  if (!fileName || !Number.isSafeInteger(input.size) || input.size < 1 || input.size > MAX_DOCUMENT_SIZE_BYTES) return null;
  if (!isDocumentContentType(input.contentType)) return null;
  const lowerName = fileName.toLowerCase();
  if (!extensions[input.contentType].some((extension) => lowerName.endsWith(extension))) return null;
  return { fileName, contentType: input.contentType, sizeBytes: input.size };
}

export function hasValidDocumentSignature(contentType: DocumentContentType, head: Buffer, tail: Buffer): boolean {
  if (contentType === "application/pdf") return head.subarray(0, 5).toString("ascii") === "%PDF-";
  if (contentType === "image/jpeg") return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (contentType === "image/png") return head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (contentType === "video/mp4") return head.length >= 8 && head.subarray(4, 8).toString("ascii") === "ftyp";
  if (contentType === "application/msword" || contentType === "application/vnd.ms-excel") {
    return head.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  }
  if (
    contentType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    || contentType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ) {
    if (!head.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) return false;
    const centralDirectory = tail.toString("utf8");
    return contentType.endsWith("wordprocessingml.document")
      ? centralDirectory.includes("word/")
      : centralDirectory.includes("xl/");
  }
  return false;
}

export function uploadGrantMatches(input: {
  tokenOwnerUserId: string;
  tokenExpiresAt: number;
  grantOwnerUserId: string;
  grantExpiresAt: Date;
  grantStatus: string;
  grantContentType: string;
  grantSizeBytes: number;
  requestUserId: string;
  requestContentType: string | undefined;
  requestSizeBytes: number;
  now: number;
}): boolean {
  return input.tokenOwnerUserId === input.requestUserId
    && input.grantOwnerUserId === input.requestUserId
    && input.tokenExpiresAt >= input.now
    && input.grantExpiresAt.getTime() >= input.now
    && input.grantStatus === "pending"
    && input.grantContentType === input.requestContentType
    && input.grantSizeBytes === input.requestSizeBytes;
}

export function mayDownloadDocument(input: {
  role: "admin" | "etm";
  userId: string;
  ownerUserId: string;
  status: "quarantined" | "approved" | "rejected";
}): boolean {
  if (input.status === "rejected") return false;
  if (input.role === "admin") return true;
  return input.status === "approved" && input.ownerUserId === input.userId;
}