# Policy assignment schema handoff

Policy assignment audiences are declared in `lib/db/src/schema/workflow.ts`
(`policy_assignments`). The foreign key to course cohorts uses the existing
declarations in `lib/db/src/schema/courseCohorts.ts`.

## Schema ownership

New schema changes in this workspace follow the managed database lifecycle:

1. Apply the Drizzle schema to the **development** database.
2. Exercise the feature against that database.
3. The normal managed release flow compares development and production schemas
   and applies the schema difference before the new application serves requests.

The existing SQL migration journal and startup runner are legacy compatibility
code. They are **not** the exclusive schema source for new managed releases.
Do not add startup DDL or deploy-build schema pushes for this feature. A
migration-only database bootstrap, without development schema synchronization,
is not a complete provisioning path for the current application (course cohorts
also have Drizzle declarations without journaled SQL migrations).

Official reference:
https://docs.replit.com/features/data-and-storage/publish-database-changes

## Non-destructive development application

The development tables for course cohorts, course enrollments, and policy
assignments were applied additively. An unrestricted development schema push
was stopped because it also proposed deleting legacy invitation columns.
Those columns and their records were not changed.

Keep the Drizzle declarations in the committed change so the standard
post-merge schema synchronization can reconcile this new table in the main
development database. If the pre-existing invitation-column warning blocks
that synchronization, preserve those columns rather than force-approving a
destructive push. Legacy invitation schema reconciliation is separate work.

No policy data backfill is needed: an absent assignment row deliberately means
the legacy all-member audience. A selected audience with an empty member array
means no assigned members, not a return to the legacy default.

## Verification

Run `pnpm --filter @workspace/api-server run test:policy-assignments` against
the development database. Its synthetic fixtures are rolled back in a
transaction, including completed signatures. It verifies all-member
compatibility, selected and cohort audiences, enrollment changes, assignment
auditing, and retained immutable evidence.

Do not run that fixture test against production. Do not treat successful
execution of only the legacy startup migration runner as evidence that the
current Drizzle schema has been provisioned.
