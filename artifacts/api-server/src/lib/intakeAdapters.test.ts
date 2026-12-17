import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalGoogleIntakeSubmissionId,
  googleIntakeSubmissionTimestamp,
  intakeFormTypes,
  normalizeGoogleIntakePayload,
  shouldAutoInviteGoogleIntake,
} from "./intakeAdapters.ts";

test("normalizes the collected Google Forms email for portal invitations", () => {
  const normalized = normalizeGoogleIntakePayload({
    formType: "instructor",
    submissionId: "response-1",
    answers: {
      Timestamp: "8/29/2026 12:00:00",
      "Email Address": " Candidate@Example.com ",
      "Full legal name": "Candidate Name",
    },
  });

  assert.equal(normalized.applicantEmail, "candidate@example.com");
  assert.equal(normalized.formType, "instructor");
  assert.equal(normalized.externalSubmissionId, "response-1");
  assert.match(canonicalGoogleIntakeSubmissionId(normalized), /^google-intake:[0-9a-f]{64}$/);
});

test("automatic invitations require both the feature flag and configured form type", () => {
  const previousEnabled = process.env.GOOGLE_INTAKE_AUTO_INVITE;
  const previousFormType = process.env.GOOGLE_INTAKE_FORM_TYPE;
  const previousWebhookEnabled = process.env.GOOGLE_INTAKE_AUTO_INVITE_WEBHOOK;

  try {
    process.env.GOOGLE_INTAKE_AUTO_INVITE = "true";
    process.env.GOOGLE_INTAKE_FORM_TYPE = "instructor";
    delete process.env.GOOGLE_INTAKE_AUTO_INVITE_WEBHOOK;

    assert.equal(shouldAutoInviteGoogleIntake("instructor"), true);
    assert.equal(shouldAutoInviteGoogleIntake("executive_team"), false);
    assert.equal(shouldAutoInviteGoogleIntake("instructor", "webhook"), false);

    process.env.GOOGLE_INTAKE_AUTO_INVITE_WEBHOOK = "true";
    assert.equal(shouldAutoInviteGoogleIntake("instructor", "webhook"), true);

    process.env.GOOGLE_INTAKE_AUTO_INVITE = "false";
    for (const formType of intakeFormTypes) {
      process.env.GOOGLE_INTAKE_FORM_TYPE = formType;
      assert.equal(shouldAutoInviteGoogleIntake(formType, "sheet"), false);
      assert.equal(shouldAutoInviteGoogleIntake(formType, "webhook"), false);
    }
    delete process.env.GOOGLE_INTAKE_AUTO_INVITE;
    assert.equal(shouldAutoInviteGoogleIntake("instructor"), false);
  } finally {
    if (previousEnabled === undefined) delete process.env.GOOGLE_INTAKE_AUTO_INVITE;
    else process.env.GOOGLE_INTAKE_AUTO_INVITE = previousEnabled;
    if (previousFormType === undefined) delete process.env.GOOGLE_INTAKE_FORM_TYPE;
    else process.env.GOOGLE_INTAKE_FORM_TYPE = previousFormType;
    if (previousWebhookEnabled === undefined) delete process.env.GOOGLE_INTAKE_AUTO_INVITE_WEBHOOK;
    else process.env.GOOGLE_INTAKE_AUTO_INVITE_WEBHOOK = previousWebhookEnabled;
  }
});

test("a company email remains the invitation identity after normalization", () => {
  // Reserved .invalid address: this test must never contact a real mailbox.
  const normalized = normalizeGoogleIntakePayload({
    formType: "executive_team",
    submissionId: "synthetic-company-identity",
    applicantEmail: " Executive@Company.Invalid ",
    answers: { "Personal email": "personal@example.invalid" },
  });
  assert.equal(normalized.applicantEmail, "executive@company.invalid");
  assert.equal(normalized.data.personal_email, "personal@example.invalid");
});

test("canonical Google identity is stable when non-identity answers are edited", () => {
  const original = normalizeGoogleIntakePayload({
    formType: "instructor",
    submissionId: "response-1",
    answers: {
      Timestamp: "8/29/2026 12:00:00",
      "Email Address": "candidate@example.com",
      Availability: "Weekdays",
    },
  });
  const edited = normalizeGoogleIntakePayload({
    formType: "instructor",
    submissionId: "different-webhook-id",
    answers: {
      Timestamp: "8/29/2026 12:00:00",
      "Email Address": "candidate@example.com",
      Availability: "Weekends",
    },
  });

  assert.equal(
    canonicalGoogleIntakeSubmissionId(original),
    canonicalGoogleIntakeSubmissionId(edited),
  );
});

test("canonical Google identity normalizes equivalent timestamp formats", () => {
  const sheet = normalizeGoogleIntakePayload({
    formType: "instructor",
    submissionId: "sheet-row",
    answers: {
      Timestamp: "8/29/2026 3:45:07 PM",
      "Email Address": "candidate@example.com",
    },
  });
  const webhook = normalizeGoogleIntakePayload({
    formType: "instructor",
    submissionId: "webhook-response",
    answers: {
      Timestamp: "2026-08-29 15:45:07",
      "Email Address": "candidate@example.com",
    },
  });

  assert.equal(googleIntakeSubmissionTimestamp(sheet), "2026-08-29T15:45:07");
  assert.equal(
    canonicalGoogleIntakeSubmissionId(sheet),
    canonicalGoogleIntakeSubmissionId(webhook),
  );
});