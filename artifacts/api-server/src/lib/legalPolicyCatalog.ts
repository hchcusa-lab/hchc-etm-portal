import { createHash } from "node:crypto";
import release from "./legal-policy-release.json" with { type: "json" };

export type PolicySnapshot = {
  slug: string;
  title: string;
  kind: "acceptance" | "acknowledgment";
  publishedAt: string;
  sections: { id: string; title: string; html: string }[];
};

// A new document, date, or action kind always produces a new immutable ID.
// Release selection is code-reviewed; no policy text can be edited by members.
export function identifyPolicy(snapshot: PolicySnapshot, requiresReview = true) {
  const contentSha256 = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  return { ...snapshot, id: `${snapshot.slug}-${contentSha256}`, contentSha256, requiresReview };
}

export const currentLegalPolicies = release.map(({ requiresReview, ...snapshot }) =>
  identifyPolicy(snapshot as PolicySnapshot, requiresReview),
);

export function matchesCurrentPolicyRelease(ids: readonly string[]): boolean {
  return ids.length === currentLegalPolicies.length
    && new Set(ids).size === ids.length
    && currentLegalPolicies.every(policy => ids.includes(policy.id));
}

export function missingLegalPolicyVersions(acceptedIds: readonly string[]): string[] {
  return currentLegalPolicies.filter(policy => policy.requiresReview && !acceptedIds.includes(policy.id)).map(policy => policy.id);
}
