import type { CourseCohort, CourseCohortInput, CourseSession } from "@workspace/api-client-react";

export type OfferingSlug = CourseCohortInput["offeringSlug"];

export type OfferingInfo = {
  label: string;
  short: string;
  days: number;
  summary: string;
  /** Member-facing description used in the training catalog. */
  description: string;
  durationLabel: string;
  category: string;
  /** Booking a consultation is not a full-course enrollment. */
  kind: "course" | "consultation";
};

export const OFFERING_ORDER: OfferingSlug[] = ["cpr-bls-provider", "cpr-instructor", "cna-course", "cna-consultation"];

export const OFFERINGS: Record<string, OfferingInfo> = {
  "cpr-bls-provider": {
    label: "CPR / BLS Provider Class",
    short: "Provider",
    days: 1,
    summary: "One 6-hour in-person class on a single date. Seats come from the cohort capacity.",
    description:
      "Hands-on CPR and Basic Life Support certification for healthcare providers: adult, child, and infant CPR, AED use, and team response, completed in a single day.",
    durationLabel: "1 day, 6 hours",
    category: "CPR",
    kind: "course",
  },
  "cpr-instructor": {
    label: "CPR Instructor Course",
    short: "Instructor",
    days: 3,
    description:
      "Become a certified CPR instructor. Two 5-hour in-person class days plus a 60-minute video session through Moodle / CNA Buddy, reserved together.",
    durationLabel: "3 sessions",
    category: "CPR",
    kind: "course",
    summary: "Two 5-hour class days plus one 60-minute video day (Moodle / CNA Buddy).",
  },
  "cna-course": {
    label: "CNA Course",
    short: "CNA",
    days: 14,
    summary: "Fourteen 8-hour class days, each on its own date.",
    description:
      "The full Certified Nursing Assistant program: fourteen 8-hour class days covering patient care skills, safety, and clinical preparation, reserved as one enrollment.",
    durationLabel: "14 days, 8 hours each",
    category: "CNA",
    kind: "course",
  },
  "cna-consultation": {
    label: "CNA Consultation",
    short: "Consultation",
    days: 1,
    summary: "One private 30-minute one-on-one appointment. Each time slot seats exactly one person.",
    description:
      "A private 30-minute one-on-one conversation with an HCHC instructor about the CNA path, prerequisites, and whether the full course fits your goals. This is not a course enrollment.",
    durationLabel: "30 minutes",
    category: "CNA",
    kind: "consultation",
  },
};

export function offeringLabel(slug: string) {
  return OFFERINGS[slug]?.label ?? slug;
}

export function isConsultation(slug: string) {
  return OFFERINGS[slug]?.kind === "consultation";
}

export function sessionShape(slug: string, index: number): { kind: CourseSession["kind"]; minutes: number } {
  if (slug === "cpr-bls-provider") return { kind: "class", minutes: 360 };
  if (slug === "cna-consultation") return { kind: "class", minutes: 30 };
  if (slug === "cpr-instructor") {
    return index === 2 ? { kind: "video", minutes: 60 } : { kind: "class", minutes: 300 };
  }
  return { kind: "class", minutes: 480 };
}

export const VIDEO_LOCATION_DEFAULT = "Online via Moodle / CNA Buddy";

export function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function isValidTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function safeTz(tz: string) {
  return isValidTimezone(tz) ? tz : "UTC";
}

export function localDateKey(iso: string, tz: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz(tz),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function formatDay(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: safeTz(tz),
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

export function formatTime(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: safeTz(tz),
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function tzAbbrev(iso: string, tz: string) {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: safeTz(tz), timeZoneName: "short" })
    .formatToParts(new Date(iso))
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? tz;
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** Browser-local "YYYY-MM-DDTHH:mm" for datetime-local inputs. */
export function isoToLocalInput(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Interprets a datetime-local value in the browser timezone and returns explicit UTC ISO. */
export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function firstStart(cohort: Pick<CourseCohort, "sessions">) {
  const times = cohort.sessions.map((s) => Date.parse(s.startsAt)).filter((t) => !Number.isNaN(t));
  return times.length ? Math.min(...times) : null;
}

export function lastEnd(cohort: Pick<CourseCohort, "sessions">) {
  const times = cohort.sessions.map((s) => Date.parse(s.endsAt)).filter((t) => !Number.isNaN(t));
  return times.length ? Math.max(...times) : null;
}

/** Client-side readiness check that mirrors the opening rules. Backend remains the authority. */
export function scheduleIssues(
  slug: string,
  timezone: string,
  sessions: CourseSession[],
  nowMs: number,
): string[] {
  const issues: string[] = [];
  const expected = OFFERINGS[slug]?.days ?? 0;
  if (sessions.length !== expected) {
    issues.push(`Needs exactly ${expected} session${expected === 1 ? "" : "s"} (has ${sessions.length}).`);
  }
  if (!isValidTimezone(timezone)) issues.push("Timezone is not a recognized IANA zone.");
  const dates = new Set<string>();
  let prev = -Infinity;
  sessions.forEach((s, i) => {
    const start = Date.parse(s.startsAt);
    const end = Date.parse(s.endsAt);
    const shape = sessionShape(slug, i);
    const n = i + 1;
    if (Number.isNaN(start) || Number.isNaN(end)) {
      issues.push(`Day ${n} has no valid start time.`);
      return;
    }
    if (s.kind !== shape.kind) issues.push(`Day ${n} must be a ${shape.kind} session.`);
    if (Math.round((end - start) / 60000) !== shape.minutes) issues.push(`Day ${n} must last ${shape.minutes} minutes.`);
    if (start <= nowMs) issues.push(`Day ${n} starts in the past.`);
    if (start <= prev) issues.push(`Day ${n} is not after the previous day.`);
    prev = start;
    if (!s.location.trim()) issues.push(`Day ${n} needs a location.`);
    const key = localDateKey(s.startsAt, timezone);
    if (dates.has(key)) issues.push(`Day ${n} shares a local date with another day.`);
    dates.add(key);
  });
  return issues;
}

export function apiErrorMessage(err: unknown, fallback: string) {
  if (err && typeof err === "object" && "data" in err) {
    const data = (err as { data: unknown }).data;
    if (data && typeof data === "object" && "error" in data) {
      const msg = (data as { error: unknown }).error;
      if (typeof msg === "string" && msg.trim()) return msg.slice(0, 300);
    }
  }
  return fallback;
}

export const STATUS_STYLES: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-muted text-muted-foreground border-border" },
  open: { label: "Enrollment open", cls: "bg-secondary/10 text-secondary border-secondary/30" },
  closed: { label: "Enrollment closed", cls: "bg-accent text-accent-foreground border-chart-3/40" },
  cancelled: { label: "Course cancelled", cls: "bg-destructive/10 text-destructive border-destructive/30" },
};

/** Estimate server "now" from the catalog's serverTime and when it was fetched. */
export function serverNow(serverTime: string | undefined, fetchedAt: number) {
  const st = serverTime ? Date.parse(serverTime) : NaN;
  if (Number.isNaN(st) || !fetchedAt) return Date.now();
  return Date.now() + (st - fetchedAt);
}

export const LIST_POLL_MS = 30_000;
