# Department Operations isolation verification

Date: 2026-11-24  
Environment: development portal and shared development database only  
Result: **PASS**

## Scope and setup

Two newly created, controlled Clerk identities had active ETM portal accounts
and profiles. Each was a lead member of a different newly created active
department: Finance or HR. Each department had one queued general work item
assigned to its own ETM. Neither identity had administrator privileges.

Separate authenticated browser contexts exercised `/workspace/departments`.
The portal account's Clerk identity matched the actual signed-in Clerk identity;
`GET /api/portal/me` confirmed the expected account, role, and active status
before testing. No authentication bypass or application changes were used.

## Results

Every check below passed for **both** ETMs unless marked anonymous.

| Check | Observed result |
| --- | --- |
| List departments | HTTP 200; only own department and work item returned |
| List with the other department ID in the query string | Remained scoped to own membership; no other department or item disclosed |
| Operations Center visibility | Own department and item visible; other department and item absent |
| Start own work through the UI | Successful update; `in_progress` persisted in the database |
| Complete own work through the UI with evidence | Completed state and 100% completion shown; evidence and completion timestamp persisted |
| PATCH other department and its work item | HTTP 404, `Department workspace not found` |
| PATCH own department with the other department's work item ID | HTTP 404, `Work item not found` |
| Request approval for the other department's work | HTTP 404; no approval created |
| Read administrator department endpoint | HTTP 403 |
| Anonymous list departments | HTTP 401 JSON, not a redirect |
| Anonymous PATCH either work item | HTTP 401 JSON |
| Anonymous request approval for either work item | HTTP 401 JSON |
| Database inspection after rejected requests | No unauthorized state, evidence, completion timestamp, or approval changes |

Cross-department attempts ran after Start and before Complete, while both items
were actionable. Anonymous attempts ran after completion. Database checks
confirmed the expected states before and after these attempts.

Screenshots captured both users' initial isolated views and completed work views.
Four generated audit events matched the two Start and two Complete actions;
individual audit metadata was not inspected.

## Cleanup

Cleanup targeted only exact generated identities and records.

- Deleted four generated audit events.
- Deleted two generated departments, cascading two memberships and two work items.
- Deleted two generated profiles and two portal accounts.
- Deleted both Clerk test identities; subsequent lookups returned no matches.
- Verified zero generated identities, profiles, departments, memberships, work
  items, approvals, or audit events remained.
- Pre-existing portal account, department, and work-item counts were unchanged.

## Reproduction outline

1. Create two unique development test identities and active ETM portal accounts,
   mapping each account to the real Clerk identity returned by the login helper.
2. Create isolated active departments, one membership and assigned general work
   item per account. Record all created IDs for cleanup.
3. Authenticate separate browser contexts and confirm `/api/portal/me`.
4. Run the visibility, Start, direct-request rejection, and Complete checks above,
   checking persisted state after successful and rejected actions.
5. Check the API from a fresh anonymous context.
6. In cleanup, remove only generated audit records, departments and dependent
   records, profiles, portal accounts, and authentication identities. Confirm no
   generated records remain.

## Limits

This confirms the requested development two-department isolation journey, not
production sign-in. It does not cover membership revocation during a session,
same-department assignment boundaries, mutation rate limits, or a signed-out
browser page visit. Anonymous API rejection was verified directly.

No application source, authorization policy, or production data was changed.
