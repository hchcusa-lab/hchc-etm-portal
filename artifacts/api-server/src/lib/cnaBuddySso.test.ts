import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { after, test } from "node:test";
import {
  buildCnaBuddySsoRedirect,
  cnaBuddyRoleForPortalRole,
  mintCnaBuddySsoAssertion,
} from "./cnaBuddySso.ts";

const originalPrivateKey = process.env.CNA_BUDDY_SSO_PRIVATE_KEY;
const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
});
const testPrivateKey = privateKey
  .export({ format: "pem", type: "pkcs8" })
  .toString();
process.env.CNA_BUDDY_SSO_PRIVATE_KEY = testPrivateKey;

after(() => {
  if (originalPrivateKey === undefined) {
    delete process.env.CNA_BUDDY_SSO_PRIVATE_KEY;
  } else {
    process.env.CNA_BUDDY_SSO_PRIVATE_KEY = originalPrivateKey;
  }
});

test("mints a signed, audience-restricted, short-lived CNA Buddy assertion", () => {
  const assertion = mintCnaBuddySsoAssertion(
    {
      hchcusaUserId: "8f3d72b1-5f8a-4c91-8a2d-1c3e4f5a6b7c",
      email: "Member@HCHCUSA.com",
      firstName: "Test",
      lastName: "Member",
      cnaBuddyRole: "student",
      sourceRole: "etm",
    },
    new Date("2026-09-11T12:00:00.000Z"),
  );

  const [headerPart, payloadPart, signaturePart] = assertion.split(".");
  const header = JSON.parse(Buffer.from(headerPart, "base64url").toString());
  const payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString());

  assert.deepEqual(header, { alg: "ES256", typ: "JWT" });
  assert.equal(payload.iss, "https://hchcusa.app");
  assert.equal(payload.aud, "https://cnabuddy.app");
  assert.equal(payload.sub, "8f3d72b1-5f8a-4c91-8a2d-1c3e4f5a6b7c");
  assert.equal(payload.email, "member@hchcusa.com");
  assert.equal(payload.role, "student");
  assert.equal(payload.sourceRole, "etm");
  assert.equal(payload.exp - payload.iat, 60);
  assert.match(payload.jti, /^[0-9a-f-]{36}$/i);
  assert.equal(Buffer.from(signaturePart, "base64url").length, 64);
  assert.equal(
    verify(
      "sha256",
      Buffer.from(`${headerPart}.${payloadPart}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signaturePart, "base64url"),
    ),
    true,
  );
});

test("constructs only the fixed CNA Buddy callback and maps least-privilege roles", () => {
  const assertion = "header.payload.signature";
  assert.equal(
    buildCnaBuddySsoRedirect(assertion),
    "https://cnabuddy.app/sso/hchcusa#token=header.payload.signature",
  );
  assert.equal(cnaBuddyRoleForPortalRole("admin"), "admin");
  assert.equal(cnaBuddyRoleForPortalRole("etm"), "student");
  assert.throws(() => buildCnaBuddySsoRedirect("https://evil.example/token"));
});

test("rejects malformed identity claims before signing", () => {
  assert.throws(
    () =>
      mintCnaBuddySsoAssertion({
        hchcusaUserId: "not-a-user-id",
        email: "not-an-email",
        firstName: "Test",
        lastName: "Member",
        cnaBuddyRole: "student",
        sourceRole: "etm",
      }),
    /Invalid CNA Buddy SSO subject/,
  );
});

test("fails closed when the signing key is missing or is not a P-256 key", () => {
  delete process.env.CNA_BUDDY_SSO_PRIVATE_KEY;
  assert.throws(
    () =>
      mintCnaBuddySsoAssertion({
        hchcusaUserId: "8f3d72b1-5f8a-4c91-8a2d-1c3e4f5a6b7c",
        email: "member@hchcusa.com",
        firstName: "Test",
        lastName: "Member",
        cnaBuddyRole: "student",
        sourceRole: "etm",
      }),
    /not configured/,
  );

  const { privateKey: rsaPrivateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  process.env.CNA_BUDDY_SSO_PRIVATE_KEY = rsaPrivateKey
    .export({ format: "pem", type: "pkcs8" })
    .toString();
  assert.throws(
    () =>
      mintCnaBuddySsoAssertion({
        hchcusaUserId: "8f3d72b1-5f8a-4c91-8a2d-1c3e4f5a6b7c",
        email: "member@hchcusa.com",
        firstName: "Test",
        lastName: "Member",
        cnaBuddyRole: "student",
        sourceRole: "etm",
      }),
    /P-256/,
  );
  process.env.CNA_BUDDY_SSO_PRIVATE_KEY = testPrivateKey;
});

test("accepts a single-line base64 encoding of the private PEM", () => {
  process.env.CNA_BUDDY_SSO_PRIVATE_KEY =
    Buffer.from(testPrivateKey, "utf8").toString("base64");
  const assertion = mintCnaBuddySsoAssertion({
    hchcusaUserId: "8f3d72b1-5f8a-4c91-8a2d-1c3e4f5a6b7c",
    email: "member@hchcusa.com",
    firstName: "Test",
    lastName: "Member",
    cnaBuddyRole: "student",
    sourceRole: "etm",
  });
  assert.equal(assertion.split(".").length, 3);
  process.env.CNA_BUDDY_SSO_PRIVATE_KEY = testPrivateKey;
});