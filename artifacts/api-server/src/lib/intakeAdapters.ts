import { createHash } from "crypto";

export const intakeFormTypes = ["executive_team", "cna", "cpr", "instructor"] as const;
export type IntakeFormType = (typeof intakeFormTypes)[number];
export type GoogleIntakeSource = "sheet" | "webhook";

const sensitiveFieldPattern = /(ssn|social.?security|tax.?id|password|secret|token|routing|bank|account.?number|medical|diagnos|medication|health|date.?of.?birth|birth.?date|dob|license.*number|credential.*number|telephone|phone|street.*address|electronic.*signature|resume|curriculum.?vitae|certificate|supporting.?document|written.?agreement|file|upload)/i;

export type NormalizedIntake = {
  formType: IntakeFormType;
  externalSubmissionId: string;
  applicantEmail: string;
  data: Record<string, unknown>;
};

export function shouldAutoInviteGoogleIntake(
  formType: IntakeFormType,
  source: GoogleIntakeSource = "sheet",
): boolean {
  const enabled = process.env.GOOGLE_INTAKE_AUTO_INVITE?.trim().toLowerCase() === "true";
  const configuredFormType = process.env.GOOGLE_INTAKE_FORM_TYPE?.trim();
  const webhookEnabled = process.env.GOOGLE_INTAKE_AUTO_INVITE_WEBHOOK?.trim().toLowerCase() === "true";
  return enabled
    && configuredFormType === formType
    && (source === "sheet" || webhookEnabled);
}

export function normalizeGoogleIntakeTimestamp(value: unknown): string {
  const raw = String(value ?? "").trim();
  const match = /^(\d{1,4})[/-](\d{1,2})[/-](\d{1,4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AP]M))?$/i.exec(raw);
  if (!match) throw new Error("The response timestamp format is invalid");

  const first = Number(match[1]);
  const second = Number(match[2]);
  const third = Number(match[3]);
  const year = match[1].length === 4 ? first : third;
  const month = match[1].length === 4 ? second : first;
  const day = match[1].length === 4 ? third : second;
  let hour = Number(match[4]);
  const minute = Number(match[5]);
  const secondOfMinute = Number(match[6] ?? "0");
  const meridiem = match[7]?.toUpperCase();
  if (meridiem) {
    if (hour < 1 || hour > 12) throw new Error("The response timestamp hour is invalid");
    if (hour === 12) hour = 0;
    if (meridiem === "PM") hour += 12;
  }
  const comparable = new Date(Date.UTC(year, month - 1, day, hour, minute, secondOfMinute));
  if (
    comparable.getUTCFullYear() !== year
    || comparable.getUTCMonth() !== month - 1
    || comparable.getUTCDate() !== day
    || comparable.getUTCHours() !== hour
    || comparable.getUTCMinutes() !== minute
    || comparable.getUTCSeconds() !== secondOfMinute
  ) throw new Error("The response timestamp is invalid");
  return comparable.toISOString().slice(0, 19);
}

export function googleIntakeSubmissionTimestamp(
  intake: Pick<NormalizedIntake, "data">,
): string {
  const timestampKey = Object.keys(intake.data).find((key) => key.includes("timestamp"));
  if (!timestampKey) throw new Error("A response timestamp is required");
  return normalizeGoogleIntakeTimestamp(intake.data[timestampKey]);
}

export function canonicalGoogleIntakeSubmissionId(
  intake: Pick<NormalizedIntake, "applicantEmail" | "data" | "formType">,
): string {
  const timestamp = googleIntakeSubmissionTimestamp(intake);
  const digest = createHash("sha256")
    .update(`${intake.formType}\0${timestamp}\0${intake.applicantEmail}`)
    .digest("hex");
  return `google-intake:${digest}`;
}

function normalizeFieldName(name: string): string {
  return name.trim().replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "").toLowerCase();
}

function flattenAnswer(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.length === 1 ? value[0] : value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function findEmail(data: Record<string, unknown>, explicitEmail?: string): string | undefined {
  const candidates = explicitEmail ? [explicitEmail] : Object.entries(data)
    .filter(([key]) => key.includes("email"))
    .map(([, value]) => (typeof value === "string" ? value : ""));
  const email = candidates.map((value) => value.trim().toLowerCase()).find((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
  return email;
}

/**
 * Adapts Google Forms/Sheets named values into the normalized intake shape.
 * Each future form type uses this same boundary; only the formType is persisted
 * so downstream review and approval do not depend on the vendor payload shape.
 */
export function normalizeGoogleIntakePayload(input: {
  formType: IntakeFormType;
  submissionId: string;
  applicantEmail?: string;
  answers?: Record<string, unknown>;
  namedValues?: Record<string, unknown>;
  data?: Record<string, unknown>;
}): NormalizedIntake {
  const sourceAnswers = input.answers ?? input.namedValues ?? input.data ?? {};
  const normalizedData = Object.fromEntries(
    Object.entries(sourceAnswers)
      .map(([key, value]) => [normalizeFieldName(key), flattenAnswer(value)] as const)
      .filter(([key]) => key.length > 0),
  );
  const applicantEmail = findEmail(normalizedData, input.applicantEmail);
  if (!applicantEmail) throw new Error("A verified applicant email is required in the intake submission");
  return {
    formType: input.formType,
    externalSubmissionId: input.submissionId.trim(),
    applicantEmail,
    data: normalizedData,
  };
}

function redactValue(value: unknown, key?: string): unknown {
  if (key && sensitiveFieldPattern.test(key)) return "[redacted]";
  if (Array.isArray(value)) return value.map((item) => redactValue(item));
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([childKey, childValue]) => [childKey, redactValue(childValue, childKey)]));
  return value;
}

export function redactIntakeData(data: Record<string, unknown>): Record<string, unknown> {
  return redactValue(data) as Record<string, unknown>;
}

export function intakeFieldLabel(key: string): string {
  return key.replace(/[_-]+/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}