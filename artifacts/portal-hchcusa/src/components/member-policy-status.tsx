import { useGetMemberLegalPolicyStatus } from "@workspace/api-client-react";

export function MemberPolicyStatus({ userId }: { userId: string }) {
  const status = useGetMemberLegalPolicyStatus(userId, { query: {
    queryKey: [`/api/admin/members/${userId}/legal-policies`], staleTime: 0, refetchInterval: 60_000,
  } });
  if (status.isLoading) return <p role="status">Loading acceptance evidence…</p>;
  if (status.isError || !status.data) return <p role="alert">Unable to load acceptance evidence.</p>;
  return (
    <section className="space-y-4 py-3" aria-label="Member policy evidence">
      <h2 className="font-medium">Portal policy acceptance</h2>
      <p>{status.data.requiresReview ? "Review required — no current evidence for all required policies." : "Current policies accepted; privacy notice acknowledged."}</p>
      <ul className="space-y-1">
        {status.data.policies.map(policy => <li key={policy.id}>
          {policy.title}: {status.data!.missingVersionIds.includes(policy.id) ? "Review required" : "Recorded"}
        </li>)}
      </ul>
      <h3 className="font-medium">Acceptance history</h3>
      {status.data.receipts.length === 0 && <p>No versioned acceptance is on record. Legacy use has not been treated as acceptance.</p>}
      {status.data.receipts.map(receipt => <div key={receipt.id} className="rounded border bg-card p-3 whitespace-normal space-y-1">
        <p className="font-medium">{receipt.policy.title} — {receipt.policy.kind === "acknowledgment" ? "Acknowledged" : "Accepted"}</p>
        <p>Recorded: {new Date(receipt.recordedAt).toLocaleString()} · {receipt.source === "invitation" ? "Invitation activation" : "Portal review"}</p>
        <p>Published: {new Date(receipt.policy.publishedAt).toLocaleDateString("en-US", { timeZone: "UTC" })}</p>
        <p className="break-all">Authenticated identity: {receipt.clerkUserId}</p>
        <p className="break-all">Request reference: {receipt.requestId}</p>
        {receipt.invitationId && <p className="break-all">Invitation: {receipt.invitationId}</p>}
        <p className="break-all">Version: {receipt.policy.id}</p>
        <a className="underline underline-offset-2" target="_blank" rel="noopener noreferrer"
          href={`${import.meta.env.BASE_URL}policies/${receipt.policy.slug}?version=${encodeURIComponent(receipt.policy.id)}`}>
          View exact policy text <span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>)}
    </section>
  );
}
