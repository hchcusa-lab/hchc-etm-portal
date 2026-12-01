import { useState } from "react";
import type { LegalPolicyVersion } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";

export function LegalPolicyReview({ policies, onConfirm, pending, error, invitation = false }: {
  policies: LegalPolicyVersion[];
  onConfirm: () => void;
  pending: boolean;
  error: boolean;
  invitation?: boolean;
}) {
  const [checked, setChecked] = useState<string[]>([]);
  const ready = policies.length === 3 && policies.every(policy => checked.includes(policy.id));
  return (
    <section className="space-y-5 text-left" aria-labelledby="policy-review-title">
      <header>
        <h1 id="policy-review-title" className="text-2xl font-display font-medium">Review portal policies</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {invitation ? "Before activating your invitation, " : "Before continuing, "}
          review the current policies. Your selections will be recorded with your authenticated account and the time.
        </p>
      </header>
      <div className="space-y-4">
        {policies.map(policy => (
          <label key={policy.id} className="flex items-start gap-3 rounded-lg border p-4 text-sm">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 shrink-0"
              checked={checked.includes(policy.id)}
              disabled={pending}
              onChange={event => setChecked(previous => event.target.checked ? [...previous, policy.id] : previous.filter(id => id !== policy.id))}
            />
            <span className="min-w-0">
              {policy.kind === "acknowledgment" ? "I acknowledge the " : "I agree to the "}
              <a
                className="font-medium underline underline-offset-2"
                href={`${import.meta.env.BASE_URL}policies/${policy.slug}?version=${encodeURIComponent(policy.id)}`}
                target="_blank" rel="noopener noreferrer"
              >{policy.title} <span className="sr-only">(opens in a new tab)</span></a>.
              <span className="mt-1 block text-xs text-muted-foreground">
                Published {new Date(policy.publishedAt).toLocaleDateString("en-US", { timeZone: "UTC" })} · Version {policy.contentSha256.slice(0, 12)}
              </span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Acknowledging the Privacy Policy confirms you received the notice. It is not consent to processing.
      </p>
      {error && <p role="alert" className="text-sm text-destructive">Could not save your selections. The policies may have changed. Reload this page to review the latest versions and try again.</p>}
      <Button className="w-full" disabled={!ready || pending} onClick={onConfirm} data-testid="button-confirm-legal-policies">
        {pending ? "Saving…" : invitation ? "Accept and activate portal access" : "Save and continue"}
      </Button>
    </section>
  );
}
