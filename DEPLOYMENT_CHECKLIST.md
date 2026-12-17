# Deployment checklist

- Google intake approval mode was restored in shared configuration on 2026-11-24 UTC. Follow [the identity-approval cutover runbook](docs/intake-approval-cutover.md) before approving company-email invitations; confirm the published runtime picks up the setting during the separately authorized release.
- Confirm database migrations complete and the API and portal are healthy.
- After each new portal build is deployed, an administrator must publish a What's New update for that build before or shortly after deployment.
- On the admin What's New page, confirm the deployment reminder clears after publishing.
- Review the preview, then explicitly confirm whether to email active ETMs. The sample CPR Instructor Class announcement is a draft only; it is never sent automatically.
- Review the email batch status and failures after publishing.
