import assert from "node:assert/strict";
import test from "node:test";
import {
  matchCalendlyEventType,
  buildCalendlyOfferings,
  validCalendlySchedulingUrl,
  OFFERINGS,
  type CalendlyEventType,
} from "./calendly.ts";

const cprProviderOffering = OFFERINGS[0];

test("matches a class only to an active dedicated event with the correct duration", () => {
  const eventTypes: CalendlyEventType[] = [
    {
      name: "30 Minute Meeting",
      active: true,
      scheduling_url: "https://calendly.com/hchcusa-yykz/30min",
    },
    {
      name: "HCHC CPR and BLS Provider Class",
      active: true,
      duration: 360,
      scheduling_url: "https://calendly.com/hchcusa-yykz/cpr-bls-provider",
    },
  ];

  assert.equal(
    matchCalendlyEventType(cprProviderOffering, eventTypes)?.scheduling_url,
    "https://calendly.com/hchcusa-yykz/cpr-bls-provider",
  );
});

test("does not silently route a class to an unrelated generic event", () => {
  const eventTypes: CalendlyEventType[] = [
    {
      name: "30 Minute Meeting",
      active: true,
      scheduling_url: "https://calendly.com/hchcusa-yykz/30min",
    },
  ];

  assert.equal(
    matchCalendlyEventType(cprProviderOffering, eventTypes),
    undefined,
  );
});

test("does not route a class to an inactive matching event", () => {
  const eventTypes: CalendlyEventType[] = [
    {
      name: "HCHC CPR and BLS Provider Class",
      active: false,
      duration: 360,
      scheduling_url: "https://calendly.com/hchcusa-yykz/cpr-bls-provider",
    },
  ];

  assert.equal(
    matchCalendlyEventType(cprProviderOffering, eventTypes),
    undefined,
  );
});

test("rejects wrong durations, unknown activity, and misleading class names", () => {
  for (const changes of [
    { duration: 30 },
    { active: undefined },
    { active: "true" },
    { name: "CPR BLS Provider Instructor Class" },
    { name: "CPR BLS Provider Class Consultation" },
    { duration_options: [30, 360] },
  ]) {
    assert.equal(matchCalendlyEventType(cprProviderOffering, [{
      name: "CPR BLS Provider Class", active: true, duration: 360, ...changes,
    }]), undefined);
  }
});

test("rejects duplicate matching event types instead of selecting the first", () => {
  const event = { name: "CPR BLS Provider Class", active: true, duration: 360 };
  assert.equal(matchCalendlyEventType(cprProviderOffering, [event, { ...event }]), undefined);
});

test("CNA consultation cannot match full-course or generic CNA appointments", () => {
  const consultation = OFFERINGS.find((offering) => offering.slug === "cna-consultation")!;
  assert.equal(matchCalendlyEventType(consultation, [
    { name: "CNA Course Class", active: true, duration: 30 },
    { name: "CNA", active: true, duration: 30 },
  ]), undefined);
  assert.equal(matchCalendlyEventType(consultation, [
    { name: "CNA Consultation", active: true, duration: 30 },
  ])?.duration, 30);
});

test("multi-day courses cannot be booked as one continuous appointment", () => {
  const courses = buildCalendlyOfferings([
    { name: "CPR Instructor Class", active: true, duration: 660, scheduling_url: "https://calendly.com/host/instructor" },
    { name: "CNA Full Course", active: true, duration: 480, scheduling_url: "https://calendly.com/host/cna" },
  ]);
  for (const slug of ["cpr-instructor", "cna-course"]) {
    const course = courses.find((offering) => offering.slug === slug)!;
    assert.equal(course.providerConfigured, false);
    assert.equal(course.schedulingUrl, null);
  }
});

test("catalogue exposes four distinct offerings with confirmed course structures", () => {
  const courses = buildCalendlyOfferings([]);
  assert.deepEqual(courses.map((course) => [course.slug, course.recommendedDurationMinutes]), [
    ["cpr-bls-provider", 360], ["cpr-instructor", 660], ["cna-consultation", 30], ["cna-course", 6720],
  ]);
  assert.match(courses[3].durationLabel, /14 days/);
  assert.match(courses[1].durationLabel, /2 days/);
  assert.match(courses[3].schedulingNote, /reserve all 14 course days together/);
  assert.match(courses[1].schedulingNote, /reserve every course day together/);
  assert.ok(courses.every((course) => !course.providerConfigured && course.schedulingUrl === null));
});

test("unsafe or missing provider URLs never produce configured booking links", () => {
  for (const url of [
    undefined, "", "javascript:alert(1)", "http://calendly.com/host/class",
    "https://calendly.com.evil.test/host/class", "https://evil.test/calendly.com/host/class",
    "https://user:password@calendly.com/host/class", "https://calendly.com/host",
  ]) {
    assert.equal(validCalendlySchedulingUrl(url), null);
    const [course] = buildCalendlyOfferings([{
      name: "CPR BLS Provider Class", active: true, duration: 360, scheduling_url: url,
    }]);
    assert.equal(course.providerConfigured, false);
    assert.equal(course.schedulingUrl, null);
  }
  const [course] = buildCalendlyOfferings([{
    name: "CPR BLS Provider Class", active: true, duration: 360,
    scheduling_url: "https://calendly.com/host/provider",
  }]);
  assert.equal(course.providerConfigured, true);
  assert.equal(course.schedulingUrl, "https://calendly.com/host/provider");
});