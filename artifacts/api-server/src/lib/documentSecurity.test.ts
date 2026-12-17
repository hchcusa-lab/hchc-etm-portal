import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_DOCUMENT_SIZE_BYTES,
  hasValidDocumentSignature,
  mayDownloadDocument,
  uploadGrantMatches,
  validateDocumentMetadata,
} from "./documentSecurity.ts";
import { invitationRoleForSource } from "./invitationRole.ts";

test("document metadata accepts exact size boundaries and supported extensions", () => {
  assert.ok(validateDocumentMetadata({ name: "record.pdf", size: 1, contentType: "application/pdf" }));
  assert.ok(validateDocumentMetadata({ name: "record.PDF", size: MAX_DOCUMENT_SIZE_BYTES, contentType: "application/pdf" }));
  assert.equal(validateDocumentMetadata({ name: "record.pdf", size: 0, contentType: "application/pdf" }), null);
  assert.equal(validateDocumentMetadata({ name: "record.pdf", size: MAX_DOCUMENT_SIZE_BYTES + 1, contentType: "application/pdf" }), null);
  assert.equal(validateDocumentMetadata({ name: "record.jpg", size: 10, contentType: "application/pdf" }), null);
  assert.equal(validateDocumentMetadata({ name: "../record.pdf", size: 10, contentType: "application/pdf" })?.fileName, ".._record.pdf");
});

test("document signatures validate each supported family and reject mismatches", () => {
  const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  assert.equal(hasValidDocumentSignature("application/pdf", Buffer.from("%PDF-1.7"), Buffer.alloc(0)), true);
  assert.equal(hasValidDocumentSignature("image/jpeg", Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(0)), true);
  assert.equal(hasValidDocumentSignature("image/png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(0)), true);
  assert.equal(hasValidDocumentSignature("video/mp4", Buffer.from("0000ftyp", "ascii"), Buffer.alloc(0)), true);
  assert.equal(hasValidDocumentSignature("application/msword", ole, Buffer.alloc(0)), true);
  assert.equal(hasValidDocumentSignature("application/vnd.ms-excel", ole, Buffer.alloc(0)), true);
  assert.equal(hasValidDocumentSignature("application/vnd.openxmlformats-officedocument.wordprocessingml.document", zip, Buffer.from("word/document.xml")), true);
  assert.equal(hasValidDocumentSignature("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", zip, Buffer.from("xl/workbook.xml")), true);
  assert.equal(hasValidDocumentSignature("application/pdf", Buffer.from("not-pdf"), Buffer.alloc(0)), false);
  assert.equal(hasValidDocumentSignature("application/vnd.openxmlformats-officedocument.wordprocessingml.document", zip, Buffer.from("xl/workbook.xml")), false);
});

test("upload grants enforce owner, expiry, single-use state, type, and size", () => {
  const now = Date.now();
  const valid = {
    tokenOwnerUserId: "user-a",
    tokenExpiresAt: now,
    grantOwnerUserId: "user-a",
    grantExpiresAt: new Date(now),
    grantStatus: "pending",
    grantContentType: "application/pdf",
    grantSizeBytes: 100,
    requestUserId: "user-a",
    requestContentType: "application/pdf",
    requestSizeBytes: 100,
    now,
  };
  assert.equal(uploadGrantMatches(valid), true);
  assert.equal(uploadGrantMatches({ ...valid, tokenExpiresAt: now - 1 }), false);
  assert.equal(uploadGrantMatches({ ...valid, grantExpiresAt: new Date(now - 1) }), false);
  assert.equal(uploadGrantMatches({ ...valid, requestUserId: "user-b" }), false);
  assert.equal(uploadGrantMatches({ ...valid, grantStatus: "uploaded" }), false);
  assert.equal(uploadGrantMatches({ ...valid, requestContentType: "image/jpeg" }), false);
  assert.equal(uploadGrantMatches({ ...valid, requestSizeBytes: 101 }), false);
});

test("quarantine access and form-backed invitation roles fail closed", () => {
  assert.equal(mayDownloadDocument({ role: "etm", userId: "a", ownerUserId: "a", status: "quarantined" }), false);
  assert.equal(mayDownloadDocument({ role: "etm", userId: "a", ownerUserId: "a", status: "approved" }), true);
  assert.equal(mayDownloadDocument({ role: "etm", userId: "b", ownerUserId: "a", status: "approved" }), false);
  assert.equal(mayDownloadDocument({ role: "admin", userId: "b", ownerUserId: "a", status: "quarantined" }), true);
  assert.equal(mayDownloadDocument({ role: "admin", userId: "b", ownerUserId: "a", status: "rejected" }), false);
  assert.equal(invitationRoleForSource("admin", "intake-id"), "etm");
  assert.equal(invitationRoleForSource("admin"), "admin");
});