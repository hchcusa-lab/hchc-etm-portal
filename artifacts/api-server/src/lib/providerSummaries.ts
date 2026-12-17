import { GetPortalProviderSummaryResponse } from "@workspace/api-zod/api";
import { canRoleAccessProvider, normalizeProviderLaunchUrl } from "./integrationPolicy.ts";

export type SummaryProvider = "current_lms" | "moodle" | "meetings";
type Summary = ReturnType<typeof GetPortalProviderSummaryResponse.parse>;
type Member = { id: string; verifiedEmail: string; role: "admin" | "etm" };
type Connection = { status: string; metadata: Record<string, unknown> | null };
type Options = { env?: NodeJS.ProcessEnv; fetcher?: typeof fetch; now?: number };

// Only these codes can reach the audit log. Never retain upstream errors or payloads.
export class ProviderReadError extends Error {
  readonly reason: "not_configured" | "upstream_failed" | "invalid_response" | "ownership_mismatch" | "role_not_allowed";
  constructor(reason: ProviderReadError["reason"]) {
    super(reason);
    this.reason = reason;
  }
}
const invalid = (): never => { throw new ProviderReadError("invalid_response"); };
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 1000) return invalid();
  return value;
}
function text(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 1000) return invalid();
  return value;
}
function numericId(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) return invalid();
  return value;
}
function timestamp(value: unknown): void {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) invalid();
}

async function readJson(url: URL, init: RequestInit, fetcher: typeof fetch): Promise<unknown> {
  try {
    const response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new ProviderReadError("upstream_failed");
    if (!response.body) return invalid();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 2_000_000) {
          await reader.cancel();
          return invalid();
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    if (error instanceof ProviderReadError) throw error;
    throw new ProviderReadError("upstream_failed");
  }
}

export function safeMeetingJoinUrl(value: unknown): string | null {
  if (value === null) return null;
  try {
    const url = new URL(text(value));
    // Exact approved origins, not hostname suffixes. Never allow credentials or open redirects.
    normalizeProviderLaunchUrl("meetings", url.origin);
    if (url.protocol !== "https:" || url.username || url.password) return invalid();
    return url.href;
  } catch {
    return invalid();
  }
}

async function moodleSummary(origin: string, token: string, member: Member, fetcher: typeof fetch): Promise<Summary["courses"]> {
  async function call(method: string, fields: Record<string, string>) {
    const result = await readJson(new URL("/webservice/rest/server.php", origin), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ wstoken: token, wsfunction: method, moodlewsrestformat: "json", ...fields }).toString(),
    }, fetcher);
    if (result && !Array.isArray(result) && typeof result === "object" && "exception" in result) {
      throw new ProviderReadError("upstream_failed");
    }
    return result;
  }
  const users = list(await call("core_user_get_users_by_field", { field: "email", "values[0]": member.verifiedEmail }));
  if (users.length !== 1) throw new ProviderReadError("ownership_mismatch");
  const user = object(users[0]);
  if (text(user.email).toLowerCase() !== member.verifiedEmail.toLowerCase()) throw new ProviderReadError("ownership_mismatch");
  const userId = String(numericId(user.id));
  const courses = list(await call("core_enrol_get_users_courses", { userid: userId }));
  return courses.map((raw) => {
    const course = object(raw);
    const progress = course.progress;
    if (progress != null && (typeof progress !== "number" || !Number.isFinite(progress) || progress < 0 || progress > 100)) return invalid();
    // Moodle's enddate is the course closing date, NOT a learner due date.
    // core_enrol_get_users_courses does not expose individual due dates.
    return {
      id: String(numericId(course.id)),
      title: text(course.fullname),
      status: course.completed === true || progress === 100 ? "completed" as const
        : typeof progress === "number" ? progress > 0 ? "in_progress" as const : "not_started" as const
        : "unknown" as const,
      dueAt: null,
    };
  });
}

async function zoomSummary(origin: string, token: string, member: Member, fetcher: typeof fetch, now: number): Promise<Summary["meetings"]> {
  // The URL targets the verified account, and the response must independently
  // confirm the account's email before any meeting join URL is exposed.
  const headers = { Authorization: `Bearer ${token}` };
  const user = object(await readJson(new URL(`/v2/users/${encodeURIComponent(member.verifiedEmail)}`, origin), { headers }, fetcher));
  if (text(user.email).toLowerCase() !== member.verifiedEmail.toLowerCase()) throw new ProviderReadError("ownership_mismatch");
  const hostId = text(user.id);
  const meetings: Summary["meetings"] = [];
  let nextPage = "";
  const seenTokens = new Set<string>();
  for (let page = 0; page < 10; page++) {
    const url = new URL(`/v2/users/${encodeURIComponent(hostId)}/meetings`, origin);
    url.searchParams.set("type", "upcoming");
    url.searchParams.set("page_size", "100");
    if (nextPage) url.searchParams.set("next_page_token", nextPage);
    const response = object(await readJson(url, { headers }, fetcher));
    for (const raw of list(response.meetings)) {
      const meeting = object(raw);
      if (meeting.host_id !== hostId) throw new ProviderReadError("ownership_mismatch");
      // Recurring meetings without a fixed time have no upcoming occurrence to show.
      if (meeting.type === 3 && !meeting.start_time) continue;
      timestamp(meeting.start_time);
      const startsAt = new Date(meeting.start_time as string);
      if (typeof meeting.duration !== "number" || !Number.isFinite(meeting.duration) || meeting.duration <= 0 || meeting.duration > 1440) return invalid();
      const endsAt = new Date(startsAt.getTime() + meeting.duration * 60000);
      if (endsAt.getTime() <= now) continue;
      meetings.push({
        id: String(numericId(meeting.id)), title: text(meeting.topic), startsAt, endsAt,
        joinUrl: safeMeetingJoinUrl(meeting.join_url ?? null),
      });
    }
    if (response.next_page_token == null || response.next_page_token === "") {
      return meetings.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    }
    nextPage = text(response.next_page_token);
    if (seenTokens.has(nextPage)) return invalid();
    seenTokens.add(nextPage);
  }
  // Never show a silently truncated calendar.
  return invalid();
}

export async function readProviderSummary(
  provider: SummaryProvider, member: Member, connection: Connection | undefined, options: Options = {},
): Promise<Summary> {
  if (!canRoleAccessProvider(member.role, provider)) throw new ProviderReadError("role_not_allowed");
  const empty = { provider, courses: [], meetings: [] };
  if (!connection || connection.status !== "configurable") return { ...empty, status: "disconnected" };
  const env = options.env ?? process.env;
  const prefix = `ETM_${provider.toUpperCase()}`;
  const token = env[`${prefix}_API_TOKEN`];
  const originValue = env[`${prefix}_API_ORIGIN`];
  if (!token || !originValue) throw new ProviderReadError("not_configured");
  let origin: string;
  try {
    normalizeProviderLaunchUrl(provider, text(connection.metadata?.launchUrl));
    origin = normalizeProviderLaunchUrl(provider, originValue);
  } catch {
    throw new ProviderReadError("not_configured");
  }
  const fetcher = options.fetcher ?? fetch;
  if (provider === "moodle" && env.ETM_MOODLE_API_MODE !== "summary") {
    return { ...empty, status: "connected", courses: await moodleSummary(origin, token, member, fetcher) };
  }
  if (provider === "meetings" && origin === "https://api.zoom.us" && env.ETM_MEETINGS_API_MODE !== "summary") {
    return { ...empty, status: "connected", meetings: await zoomSummary(origin, token, member, fetcher, options.now ?? Date.now()) };
  }
  // An explicitly configured read-only gateway supports existing LMS/calendar vendors.
  // Both request and response are bound to the authenticated member, never a client-supplied ID.
  const url = new URL("/api/portal/summary", origin);
  url.searchParams.set("memberId", member.id);
  url.searchParams.set("email", member.verifiedEmail);
  url.searchParams.set("capability", provider === "meetings" ? "meetings" : "training");
  const data = object(await readJson(url, { headers: { Authorization: `Bearer ${token}` } }, fetcher));
  if (data.memberId !== member.id || data.email !== member.verifiedEmail) throw new ProviderReadError("ownership_mismatch");
  try {
    if (provider !== "meetings") {
      const rows = list(data.courses);
      for (const row of rows) {
        const course = object(row);
        text(course.id);
        text(course.title);
        if (course.dueAt !== null) timestamp(course.dueAt);
      }
      const courses = GetPortalProviderSummaryResponse.shape.courses.parse(rows);
      return { ...empty, status: "connected", courses };
    }
    const rows = list(data.meetings);
    for (const row of rows) {
      const meeting = object(row);
      text(meeting.id);
      text(meeting.title);
      timestamp(meeting.startsAt);
      timestamp(meeting.endsAt);
    }
    const meetings = GetPortalProviderSummaryResponse.shape.meetings.parse(rows);
    const now = options.now ?? Date.now();
    return { ...empty, status: "connected", meetings: meetings.map((meeting) => {
      if (meeting.endsAt.getTime() <= meeting.startsAt.getTime()) return invalid();
      return { ...meeting, joinUrl: safeMeetingJoinUrl(meeting.joinUrl) };
    }).filter((meeting) => meeting.endsAt.getTime() > now)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()) };
  } catch (error) {
    if (error instanceof ProviderReadError) throw error;
    return invalid();
  }
}
