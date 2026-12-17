import {
  createPrivateKey,
  randomUUID,
  sign,
  type KeyObject,
} from "node:crypto";

const ISSUER = "https://hchcusa.app";
const AUDIENCE = "https://cnabuddy.app";
export const CNA_BUDDY_SSO_CALLBACK_URL = `${AUDIENCE}/sso/hchcusa`;
const ASSERTION_TTL_SECONDS = 60;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CnaBuddyRole = "admin" | "instructor" | "student";

export interface CnaBuddySsoIdentity {
  hchcusaUserId: string;
  email: string;
  firstName: string;
  lastName: string;
  cnaBuddyRole: CnaBuddyRole;
  sourceRole: "admin" | "etm";
}

let cachedPrivateKey: { pem: string; key: KeyObject } | null = null;

function encodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function boundedText(value: string, field: string, maxLength: number): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new Error(`Invalid CNA Buddy SSO ${field}`);
  }
  return normalized;
}

function validateIdentity(identity: CnaBuddySsoIdentity): CnaBuddySsoIdentity {
  if (!UUID_PATTERN.test(identity.hchcusaUserId)) {
    throw new Error("Invalid CNA Buddy SSO subject");
  }
  const email = boundedText(identity.email, "email", 254).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw new Error("Invalid CNA Buddy SSO email");
  }
  if (!["admin", "instructor", "student"].includes(identity.cnaBuddyRole)) {
    throw new Error("Invalid CNA Buddy SSO role");
  }
  if (!["admin", "etm"].includes(identity.sourceRole)) {
    throw new Error("Invalid CNA Buddy SSO source role");
  }
  return {
    ...identity,
    email,
    firstName: boundedText(identity.firstName, "first name", 100),
    lastName: boundedText(identity.lastName, "last name", 100),
  };
}

function loadSigningKey(): KeyObject {
  const configuredPem = process.env.CNA_BUDDY_SSO_PRIVATE_KEY;
  if (!configuredPem) {
    throw new Error("CNA Buddy SSO signing is not configured");
  }

  const expandedValue = configuredPem.trim().replace(/\\n/g, "\n");
  const normalizedPem = expandedValue.includes("-----BEGIN")
    ? expandedValue
    : Buffer.from(
        expandedValue.replace(/-/g, "+").replace(/_/g, "/"),
        "base64",
      ).toString("utf8");
  if (
    !normalizedPem.startsWith("-----BEGIN PRIVATE KEY-----") &&
    !normalizedPem.startsWith("-----BEGIN EC PRIVATE KEY-----")
  ) {
    throw new Error("CNA Buddy SSO signing key is not a private PEM");
  }
  if (cachedPrivateKey?.pem === normalizedPem) return cachedPrivateKey.key;
  const key = createPrivateKey(normalizedPem);
  if (
    key.asymmetricKeyType !== "ec" ||
    key.asymmetricKeyDetails?.namedCurve !== "prime256v1"
  ) {
    throw new Error("CNA Buddy SSO requires a P-256 EC private key");
  }
  cachedPrivateKey = { pem: normalizedPem, key };
  return key;
}

export function cnaBuddyRoleForPortalRole(
  role: "admin" | "etm",
): "admin" | "student" {
  return role === "admin" ? "admin" : "student";
}

export function buildCnaBuddySsoRedirect(assertion: string): string {
  if (
    assertion.length > 4_096 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(assertion)
  ) {
    throw new Error("Invalid CNA Buddy SSO assertion");
  }
  return `${CNA_BUDDY_SSO_CALLBACK_URL}#token=${assertion}`;
}

export function mintCnaBuddySsoAssertion(
  rawIdentity: CnaBuddySsoIdentity,
  now = new Date(),
): string {
  const identity = validateIdentity(rawIdentity);
  const issuedAt = Math.floor(now.getTime() / 1000);
  const header = encodeJson({ alg: "ES256", typ: "JWT" });
  const payload = encodeJson({
    iss: ISSUER,
    aud: AUDIENCE,
    sub: identity.hchcusaUserId,
    jti: randomUUID(),
    iat: issuedAt,
    exp: issuedAt + ASSERTION_TTL_SECONDS,
    email: identity.email,
    firstName: identity.firstName,
    lastName: identity.lastName,
    role: identity.cnaBuddyRole,
    sourceRole: identity.sourceRole,
  });
  const signingInput = `${header}.${payload}`;
  const signature = sign("sha256", Buffer.from(signingInput), {
    key: loadSigningKey(),
    dsaEncoding: "ieee-p1363",
  });
  return `${signingInput}.${signature.toString("base64url")}`;
}