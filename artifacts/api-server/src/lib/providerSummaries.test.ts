import assert from "node:assert/strict";
import test from "node:test";
import { ProviderReadError, readProviderSummary, safeMeetingJoinUrl } from "./providerSummaries.ts";

const member = { id: "member-a", verifiedEmail: "member@example.com", role: "etm" as const };
const connection = { status: "configurable", metadata: { launchUrl: "https://zoom.us" } };
const env = { ETM_MEETINGS_API_ORIGIN: "https://zoom.us", ETM_MEETINGS_API_TOKEN: "test-only-token" };
const now = Date.parse("2026-11-01T12:00:00Z");
const meeting = {
  id: "meeting-1", title: "Briefing", startsAt: "2026-11-02T12:00:00Z",
  endsAt: "2026-11-02T13:00:00Z", joinUrl: "https://zoom.us/j/123?pwd=example",
};
function fetchJson(data: unknown): typeof fetch {
  return async () => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });
}
const payload = (meetings: unknown[] = [meeting]) => ({ memberId: member.id, email: member.verifiedEmail, meetings });
const rejectsReason = (reason: string) => (error: unknown) => error instanceof ProviderReadError && error.reason === reason;

test("disconnected providers do not call upstream", async () => {
  const result = await readProviderSummary("meetings", member, undefined, { fetcher: async () => { throw new Error("must not fetch"); } });
  assert.equal(result.status, "disconnected");
  assert.deepEqual(result.meetings, []);
});

test("missing credentials fail explicitly without exposing configuration", async () => {
  await assert.rejects(readProviderSummary("meetings", member, connection, { env: {} }), rejectsReason("not_configured"));
});

test("unknown runtime roles cannot read provider data", async () => {
  const user = { ...member, role: "visitor" as typeof member.role };
  await assert.rejects(readProviderSummary("meetings", user, connection, { env }), rejectsReason("role_not_allowed"));
});

test("requests use the signed-in identity and never follow redirects", async () => {
  const fetcher: typeof fetch = async (url, options) => {
    const requestUrl = new URL(String(url));
    assert.equal(requestUrl.searchParams.get("memberId"), member.id);
    assert.equal(requestUrl.searchParams.get("email"), member.verifiedEmail);
    assert.equal(options?.redirect, "error");
    assert.equal((options?.headers as Record<string, string>).Authorization, "Bearer test-only-token");
    return new Response(JSON.stringify(payload()));
  };
  const result = await readProviderSummary("meetings", member, connection, { env, fetcher, now });
  assert.equal(result.status, "connected");
  assert.equal(result.meetings[0].joinUrl, meeting.joinUrl);
  assert.equal(JSON.stringify(result).includes("test-only-token"), false);
});

test("upstream data belonging to another member fails closed", async () => {
  for (const data of [
    { ...payload(), memberId: "member-b" },
    { ...payload(), email: "someone@example.com" },
    { meetings: [meeting] },
  ]) {
    await assert.rejects(readProviderSummary("meetings", member, connection, { env, fetcher: fetchJson(data) }), rejectsReason("ownership_mismatch"));
  }
});

test("meeting summaries include current and future meetings in start order, never past meetings", async () => {
  const result = await readProviderSummary("meetings", member, connection, {
    env, now, fetcher: fetchJson(payload([
      meeting,
      { ...meeting, id: "past", startsAt: "2026-10-01T10:00:00Z", endsAt: "2026-10-01T11:00:00Z" },
      { ...meeting, id: "ongoing", startsAt: "2026-11-01T11:30:00Z", endsAt: "2026-11-01T12:30:00Z", joinUrl: null },
    ])),
  });
  assert.deepEqual(result.meetings.map((item) => item.id), ["ongoing", "meeting-1"]);
});

test("unsafe join links and invalid dates or durations fail closed", async () => {
  for (const overrides of [
    { joinUrl: "javascript:alert(1)" }, { joinUrl: "https://evil.example/join" },
    { joinUrl: "https://zoom.us.evil.example/join" }, { joinUrl: "https://user:pass@zoom.us/join" },
    { startsAt: "invalid" }, { endsAt: "2026-11-01T11:00:00Z" },
  ]) {
    await assert.rejects(readProviderSummary("meetings", member, connection, {
      env, fetcher: fetchJson(payload([{ ...meeting, ...overrides }])),
    }), rejectsReason("invalid_response"));
  }
  assert.equal(safeMeetingJoinUrl(null), null);
});

test("HTTP, network, malformed and oversized upstream responses are sanitized", async () => {
  for (const fetcher of [
    async () => new Response("private upstream details", { status: 401 }),
    async () => { throw new Error("private-token"); },
    async () => new Response("not JSON"),
    async () => new Response("x".repeat(2_000_001)),
  ] as typeof fetch[]) {
    await assert.rejects(readProviderSummary("meetings", member, connection, { env, fetcher }), (error: unknown) => {
      assert.ok(error instanceof ProviderReadError);
      assert.equal(error.message.includes("private"), false);
      return true;
    });
  }
});

test("legacy LMS returns completion state and real due dates from the summary gateway", async () => {
  const previous = process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
  process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = "current_lms=https://learn.example.com";
  try {
    const result = await readProviderSummary("current_lms", member, {
      ...connection, metadata: { launchUrl: "https://learn.example.com" },
    }, {
      env: { ETM_CURRENT_LMS_API_ORIGIN: "https://learn.example.com", ETM_CURRENT_LMS_API_TOKEN: "test" },
      fetcher: fetchJson({ memberId: member.id, email: member.verifiedEmail, courses: [
        { id: "course-a", title: "Safety", status: "completed", dueAt: "2026-12-01T00:00:00Z" },
      ] }),
    });
    assert.equal(result.courses[0].status, "completed");
    assert.equal(result.courses[0].dueAt?.toISOString(), "2026-12-01T00:00:00.000Z");
  } finally {
    if (previous === undefined) delete process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
    else process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = previous;
  }
});

test("Moodle looks up the verified email before requesting that user's enrolled courses", async () => {
  const previous = process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
  process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = "moodle=https://learn.example.com";
  try {
    const methods: string[] = [];
    const fetcher: typeof fetch = async (url, options) => {
      assert.equal(new URL(String(url)).search, "");
      const body = new URLSearchParams(String(options?.body));
      assert.equal(body.get("wstoken"), "test");
      const method = body.get("wsfunction")!;
      methods.push(method);
      if (method === "core_user_get_users_by_field") {
        assert.equal(body.get("values[0]"), member.verifiedEmail);
        return new Response(JSON.stringify([{ id: 42, email: member.verifiedEmail }]));
      }
      assert.equal(body.get("userid"), "42");
      return new Response(JSON.stringify([
        { id: 1, fullname: "Safety", progress: 100, completed: true, enddate: 1800000000 },
        { id: 2, fullname: "Orientation", progress: null },
      ]));
    };
    const result = await readProviderSummary("moodle", member, { ...connection, metadata: { launchUrl: "https://learn.example.com" } }, {
      env: { ETM_MOODLE_API_ORIGIN: "https://learn.example.com", ETM_MOODLE_API_TOKEN: "test" }, fetcher,
    });
    assert.deepEqual(methods, ["core_user_get_users_by_field", "core_enrol_get_users_courses"]);
    assert.equal(result.courses[0].status, "completed");
    assert.equal(result.courses[0].dueAt, null, "course enddate must not be mislabeled as a learner deadline");
    assert.equal(result.courses[1].status, "unknown");
  } finally {
    if (previous === undefined) delete process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
    else process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = previous;
  }
});

test("Zoom verifies ownership, follows page tokens, and returns only that host's upcoming meetings", async () => {
  const previous = process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
  process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = "meetings=https://api.zoom.us";
  try {
    const calls: URL[] = [];
    const fetcher: typeof fetch = async (input) => {
      const url = new URL(String(input));
      calls.push(url);
      if (calls.length === 1) return new Response(JSON.stringify({ id: "host-a", email: member.verifiedEmail }));
      const pageTwo = url.searchParams.get("next_page_token") === "page-two";
      return new Response(JSON.stringify({
        next_page_token: pageTwo ? "" : "page-two",
        meetings: [{
          id: pageTwo ? 124 : 123, host_id: "host-a", topic: pageTwo ? "Second" : "First",
          start_time: pageTwo ? "2026-11-03T12:00:00Z" : meeting.startsAt,
          duration: 60, join_url: meeting.joinUrl,
        }],
      }));
    };
    const result = await readProviderSummary("meetings", member, connection, {
      env: { ETM_MEETINGS_API_ORIGIN: "https://api.zoom.us", ETM_MEETINGS_API_TOKEN: "test" },
      fetcher, now,
    });
    assert.equal(calls[0].pathname, `/v2/users/${encodeURIComponent(member.verifiedEmail)}`);
    assert.equal(calls[1].pathname, "/v2/users/host-a/meetings");
    assert.equal(calls[2].searchParams.get("next_page_token"), "page-two");
    assert.deepEqual(result.meetings.map((item) => item.id), ["123", "124"]);
  } finally {
    if (previous === undefined) delete process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
    else process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = previous;
  }
});

test("Zoom rejects another account's email and meetings", async () => {
  const previous = process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
  process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = "meetings=https://api.zoom.us";
  try {
    for (const wrongEmail of [true, false]) {
      let calls = 0;
      const fetcher: typeof fetch = async () => new Response(JSON.stringify(++calls === 1
        ? { id: "host-a", email: wrongEmail ? "other@example.com" : member.verifiedEmail }
        : { meetings: [{ host_id: "host-b" }] }));
      await assert.rejects(readProviderSummary("meetings", member, connection, {
        env: { ETM_MEETINGS_API_ORIGIN: "https://api.zoom.us", ETM_MEETINGS_API_TOKEN: "test" },
        fetcher, now,
      }), rejectsReason("ownership_mismatch"));
    }
  } finally {
    if (previous === undefined) delete process.env.ETM_INTEGRATION_ALLOWED_ORIGINS;
    else process.env.ETM_INTEGRATION_ALLOWED_ORIGINS = previous;
  }
});
