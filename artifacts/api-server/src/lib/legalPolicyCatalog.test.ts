import assert from "node:assert/strict";
import test from "node:test";
import { currentLegalPolicies, identifyPolicy, matchesCurrentPolicyRelease, missingLegalPolicyVersions } from "./legalPolicyCatalog.ts";

test("every released policy has a reproducible content-addressed version and publication date", () => {
  assert.equal(currentLegalPolicies.length, 3);
  for (const policy of currentLegalPolicies) {
    const { id, contentSha256, requiresReview, ...snapshot } = policy;
    assert.equal(id, `${policy.slug}-${contentSha256}`);
    assert.equal(identifyPolicy(snapshot).id, id);
    assert.ok(Number.isFinite(Date.parse(snapshot.publishedAt)));
    assert.ok(snapshot.sections.every(section => section.html.length > 0));
    assert.equal(identifyPolicy({ ...snapshot, title: snapshot.title + " changed" }).id === id, false);
    assert.equal(identifyPolicy({ ...snapshot, publishedAt: "2099-01-01T00:00:00.000Z" }).id === id, false);
  }
});

test("privacy is acknowledged, never contractual consent", () => {
  assert.equal(currentLegalPolicies.find(policy => policy.slug === "privacy")!.kind, "acknowledgment");
  assert.ok(currentLegalPolicies.filter(policy => policy.slug !== "privacy").every(policy => policy.kind === "acceptance"));
});

test("stale, incomplete, invented and duplicate version sets cannot activate access", () => {
  const ids = currentLegalPolicies.map(policy => policy.id);
  assert.equal(matchesCurrentPolicyRelease(ids), true);
  assert.equal(matchesCurrentPolicyRelease([...ids].reverse()), true);
  for (const invalid of [[], ids.slice(1), [ids[0], ids[0], ids[2]], [...ids, "extra"], ["old-version", ...ids.slice(1)]]) {
    assert.equal(matchesCurrentPolicyRelease(invalid), false);
  }
  assert.deepEqual(missingLegalPolicyVersions([]), ids);
  assert.deepEqual(missingLegalPolicyVersions(ids), []);
  assert.deepEqual(missingLegalPolicyVersions(ids.slice(1)), [ids[0]]);
});
