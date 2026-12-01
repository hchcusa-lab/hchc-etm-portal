# Google intake identity-approval cutover

## Operational record

- Cutover date: **2026-11-24 (UTC)**.
- Shared configuration changed: `GOOGLE_INTAKE_AUTO_INVITE=false`.
- The development API workflow was restarted to pick up the setting.
- No candidate records were edited and no verification emails were sent.
- This records the approval-mode change, not independent confirmation that
  company mailboxes have been issued.
- This task does not publish or restart the production deployment. An already
  running deployment must pick up the changed configuration through the normal,
  separately authorized release process before its cutover can be confirmed.

## Expected behavior

New Google Sheets responses are stored as `submitted`. They remain in Intake
Review until an administrator starts review, approves, or rejects them. The
master switch also disables webhook auto-approval even if the separate webhook
auto-invite flag is still enabled. Automatic retries of earlier Google intake
invitations stop while this switch is false.

Existing approvals and previously sent invitations are not revoked by this
change. Importing the same response again preserves its existing status.

## Administrator identity check

1. Open **Intake Review** and verify the candidate's identity and issued HCHC
   professional email against the organization's trusted identity records.
2. Check the intake card's displayed email before choosing **Approve & send**.
   The approval endpoint sends to the stored `applicantEmail`, not to another
   email found in the answers, the signed-in administrator, or a guessed address.
3. **Do not approve a personal or incorrect address.** The current review screen
   does not change the recipient. Have the intake corrected/resubmitted using
   the intended company identity, then review that submission. Reject the
   superseded intake to prevent accidental approval.
4. On approval, the server records the reviewing administrator and time and
   creates an ETM invitation for the intake email. Check the delivery result.
   “Accepted” means the provider accepted the email, not that it was delivered.
5. Retry delivery only after rechecking the recorded identity and any provider
   failure. Existing active invitations can be reused rather than sent again.

## Verification evidence and limits

- Configuration inspection confirmed `false` in the shared environment with no
  development/production override for this key.
- The restarted development runtime reported `automaticInvitations: false`,
  zero invitations sent, and zero automatic retry attempts. Its health endpoint
  returned HTTP 200. The published runtime still reported
  `automaticInvitations: true` at 08:08 UTC; production activation remains
  outside this task's no-deployment boundary.
- A synthetic Google Sheets poll exercises the actual poller with external
  services replaced: a new response stays `submitted`, retains its normalized
  email, and triggers neither an invitation nor a delivery retry.
- Adapter tests cover the disabled master switch for every supported form type
  and both Sheets and webhook sources.
- The administrator approval handler was inspected: only approved intakes call
  the invitation service, passing the stored intake email and ETM role. The
  invitation service rechecks approval under a lock and stores that recipient.
- No real Google Form response or real mailbox was used. Provider delivery and
  production cutover were not tested by sending a live invitation.
- Eleven focused regression checks passed. API type checking passed after
  refreshing the shared libraries' generated declarations.

Do not add candidate names, email addresses, response contents, or invitation
links to this operational record.
