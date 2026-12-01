# Read-only workspace provider summaries

The native portal catalog and RSVPs remain independent. External records have no
portal update endpoint and are never saved in PostgreSQL.

## Configuration

An administrator must first enable the provider and set its approved launch
origin in the portal's integrations panel. Server configuration must also supply:

| Provider | HTTPS API origin | Credential in Replit Secrets |
| --- | --- | --- |
| Legacy LMS | `ETM_CURRENT_LMS_API_ORIGIN` | `ETM_CURRENT_LMS_API_TOKEN` |
| Moodle | `ETM_MOODLE_API_ORIGIN` | `ETM_MOODLE_API_TOKEN` |
| Meetings | `ETM_MEETINGS_API_ORIGIN` | `ETM_MEETINGS_API_TOKEN` |

The API origin must be explicitly approved for that provider by the existing
`ETM_INTEGRATION_ALLOWED_ORIGINS` setting (comma-separated `provider=https://host`
entries). This setting is trusted server configuration, not a user input. Only
approve trusted public provider/gateway origins, never internal services.
Do not put tokens in origin values, launch links, integration metadata, or the DB.

Missing credentials produce an unavailable card rather than invented records.
The currently installed Calendly connection supplies the separate live-class
catalog; it is not treated as an individual ETM's meeting calendar.

## Moodle native REST mode

The token needs access to `core_user_get_users_by_field` and
`core_enrol_get_users_courses`. The server looks up exactly one Moodle account by
the signed-in portal member's verified email and requests that account's enrolled
courses. Service tokens are sent in a POST body, never in a URL.
Completion comes from Moodle's `completed` and `progress` values. If unavailable,
the portal says progress is unavailable instead of claiming the course is unstarted.
Moodle's enrollment endpoint does not supply learner due dates: the UI explicitly
says no due date was supplied. A course closing date is not a learner deadline.
For Moodle installations exposing individual deadlines through a custom gateway,
set `ETM_MOODLE_API_MODE=summary` and use the gateway contract below.

## Zoom native meeting mode

Set `ETM_MEETINGS_API_ORIGIN=https://api.zoom.us`, approve that origin for
`meetings` in the server allowlist, and store a valid read-scoped Zoom bearer token
as `ETM_MEETINGS_API_TOKEN`. The server first verifies the Zoom user's email,
then reads `/v2/users/{id}/meetings?type=upcoming`, following page tokens.
Each meeting's `host_id` must match the verified Zoom account. This native adapter
shows meetings hosted by that member, not every meeting they were invited to.
Join URLs must separately pass the meetings-origin policy; Zoom tenant join hosts
often need explicit approval.

For invitee calendars, use the scoped gateway below instead. Automatic OAuth token
renewal is not provided by this adapter; an expired token safely produces an
unavailable card and sanitized audit event. Use a provider-managed credential
lifecycle before relying on this mode for continuous service.

## Read API gateway contract

Legacy LMS and non-Zoom meetings use an explicitly configured provider gateway.
Moodle and Zoom can also use this mode with their `ETM_*_API_MODE=summary` setting.
This is a vendor adapter contract, not a claim that arbitrary
LMS or calendar vendors natively implement this URL. Configure the existing vendor's
gateway to expose it before expecting a connected result.

`GET /api/portal/summary?memberId=<portal-id>&email=<verified-email>&capability=training|meetings`
with `Authorization: Bearer <secret>`.

The gateway must resolve the supplied verified identity to its provider account
and return only courses assigned to that account or meetings that account may join.
An organizational calendar or all-users feed must never be returned.
The response must echo BOTH `memberId` and `email` exactly. A mismatch fails closed.
Return a complete member-scoped snapshot (maximum 1,000 items and 2 MB); the gateway
must handle any vendor pagination internally. The portal does not silently truncate.

Training response:

```json
{
  "memberId": "<portal-id>",
  "email": "<verified-email>",
  "courses": [
    {
      "id": "provider-course-id",
      "title": "Assigned course",
      "status": "in_progress",
      "dueAt": "2026-12-01T17:00:00Z"
    }
  ]
}
```

Status is `not_started`, `in_progress`, `completed`, or `unknown`.
Use `null` for a due date the provider does not supply.

Meeting response:

```json
{
  "memberId": "<portal-id>",
  "email": "<verified-email>",
  "meetings": [
    {
      "id": "provider-event-id",
      "title": "Executive briefing",
      "startsAt": "2026-12-01T17:00:00Z",
      "endsAt": "2026-12-01T18:00:00Z",
      "joinUrl": "https://zoom.us/j/123"
    }
  ]
}
```

Return ISO timestamps with timezone offsets. `joinUrl` may be null. Join URLs must
be HTTPS and use an exact meetings origin from the existing approved origins
policy; add tenant-specific Zoom/Teams/Webex hosts explicitly when necessary.
Ongoing meetings remain visible until their end time. Past meetings are excluded.
All times display in the browser's local timezone.

## Safety and failures

Every summary request requires an active portal account and an entitled role.
The API accepts no target user ID: ownership is derived from the session.
Responses use `Cache-Control: private, no-store`; browser queries refresh every two
minutes and on remount/focus, and the existing Clerk listener clears query caches
on identity changes. No server-side member data cache is used.

Requests have an eight-second timeout and reject redirects. Provider errors,
invalid records, and mismatched identities produce empty unavailable summaries
and `integration_read_failed` audit events with a fixed reason code only.
No upstream error bodies, credentials, emails, or meeting URLs enter those audits.
Disconnected providers are reported as disconnected without making a network call.
