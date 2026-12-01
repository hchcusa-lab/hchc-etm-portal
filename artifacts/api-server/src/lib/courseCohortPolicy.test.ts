import assert from "node:assert/strict";
import test from "node:test";
import {
  canTransitionCourseStatus, COURSE_CAPACITY, courseCapacity, courseHasStarted,
  normalizeCourseInput, validateCourseSchedule,
  type CourseScheduleInput,
} from "./courseCohortPolicy.ts";

const now = new Date("2026-01-01T00:00:00Z");
function session(day: number, hours: number, kind: "class" | "video" = "class") {
  const start = new Date(Date.UTC(2027, 0, day, 15));
  return { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + hours * 3600_000).toISOString(), kind, location: kind === "video" ? "Moodle / CNA Buddy" : "Training center" };
}
function instructor(): CourseScheduleInput {
  return { title: "Instructor January cohort", offeringSlug: "cpr-instructor", timezone: "America/Denver", instructorId: "faith-abulu", sessions: [session(1, 5), session(2, 5), session(3, 1, "video")] };
}
function cna(): CourseScheduleInput {
  return { ...instructor(), title: "CNA January cohort", offeringSlug: "cna-course", sessions: Array.from({ length: 14 }, (_, i) => session(i + 1, 8)) };
}

test("Provider bookings require exactly one six-hour class and allow eight seats", () => {
  const input: CourseScheduleInput = { ...instructor(), offeringSlug: "cpr-bls-provider", sessions: [session(1, 6)] };
  assert.equal(validateCourseSchedule(input, true, now), null);
  assert.equal(courseCapacity(input.offeringSlug), 8);
  assert.match(validateCourseSchedule({ ...input, sessions: [session(1, 5)] }, true, now)!, /6 hours/);
  assert.match(validateCourseSchedule({ ...input, sessions: [...input.sessions, session(2, 6)] }, true, now)!, /more sessions/);
  assert.match(validateCourseSchedule({ ...input, sessions: [] }, true, now)!, /one six-hour/);
});

test("consultations are one private thirty-minute slot, not course enrollment", () => {
  const input: CourseScheduleInput = { ...instructor(), offeringSlug: "cna-consultation", sessions: [session(1, 0.5)] };
  assert.equal(validateCourseSchedule(input, true, now), null);
  assert.equal(courseCapacity(input.offeringSlug), 1);
  assert.match(validateCourseSchedule({ ...input, sessions: [session(1, 0.25)] }, true, now)!, /30 minutes/);
  assert.match(validateCourseSchedule({ ...input, sessions: [session(1, 6)] }, true, now)!, /30 minutes/);
  assert.match(validateCourseSchedule({ ...input, sessions: [session(1, 0.5, "video")] }, true, now)!, /Only the Instructor/);
  assert.match(validateCourseSchedule({ ...input, sessions: [session(1, 0.5), session(2, 0.5)] }, true, now)!, /more sessions/);
  assert.match(validateCourseSchedule({ ...input, sessions: [] }, true, now)!, /one thirty-minute/);
  assert.equal(courseCapacity("cpr-instructor"), 8);
  assert.equal(courseCapacity("cna-course"), 8);
});

test("instructor enrollment covers two five-hour days and a separate video day", () => {
  assert.equal(validateCourseSchedule(instructor(), true, now), null);
  assert.equal(COURSE_CAPACITY, 8);
});

test("CNA enrollment requires exactly fourteen eight-hour days", () => {
  assert.equal(validateCourseSchedule(cna(), true, now), null);
  const input = cna();
  input.sessions.pop();
  assert.match(validateCourseSchedule(input, true, now)!, /14/);
  assert.equal(validateCourseSchedule(input, false, now), null);
});

test("an incomplete instructor draft cannot open enrollment", () => {
  const input = instructor();
  input.sessions.pop();
  assert.equal(validateCourseSchedule(input, false, now), null);
  assert.match(validateCourseSchedule(input, true, now)!, /two five-hour/);
});

test("wrong session durations and extra course days are rejected", () => {
  const input = instructor();
  input.sessions[0] = session(1, 4);
  assert.match(validateCourseSchedule(input, true, now)!, /5 hours/);
  const extra = cna();
  extra.sessions.push(session(15, 8));
  assert.match(validateCourseSchedule(extra, true, now)!, /more sessions/);
});

test("CNA courses cannot substitute video sessions for class days", () => {
  const input = cna();
  input.sessions[0] = session(1, 1, "video");
  assert.match(validateCourseSchedule(input, true, now)!, /Only the Instructor/);
});

test("a single day cannot masquerade as multiple course days", () => {
  const input = instructor();
  input.sessions[1] = { ...session(1, 5), startsAt: "2027-01-01T20:00:00Z", endsAt: "2027-01-02T01:00:00Z" };
  assert.match(validateCourseSchedule(input, true, now)!, /separate day/);
});

test("overlapping sessions cannot publish", () => {
  const input = instructor();
  input.sessions[1] = session(1, 5);
  assert.match(validateCourseSchedule(input, true, now)!, /overlap/);
});

test("invalid timezones, unknown instructors, and blank locations are rejected", () => {
  assert.match(validateCourseSchedule({ ...instructor(), timezone: "Not/AZone" }, true, now)!, /timezone/);
  assert.match(validateCourseSchedule({ ...instructor(), instructorId: "unapproved" }, true, now)!, /approved roster/);
  const input = instructor();
  input.sessions[0].location = "   ";
  assert.match(validateCourseSchedule(input, true, now)!, /location/);
});

test("opening enrollment requires every day to be in the future", () => {
  assert.match(validateCourseSchedule(instructor(), true, new Date("2027-01-01T15:00:00Z"))!, /future/);
  assert.equal(courseHasStarted(instructor().sessions, new Date("2027-01-01T15:00:00Z")), true);
  assert.equal(courseHasStarted(instructor().sessions, now), false);
  assert.equal(courseHasStarted([], now), true);
});

test("normalization preserves instants while sorting sessions and trimming text", () => {
  const input = instructor();
  input.title = "  Instructor  ";
  input.sessions.reverse();
  const normalized = normalizeCourseInput(input);
  assert.equal(normalized.title, "Instructor");
  assert.equal(normalized.sessions[0].startsAt, "2027-01-01T15:00:00.000Z");
});

test("cancelled cohorts cannot reopen and drafts cannot close as published cohorts", () => {
  assert.equal(canTransitionCourseStatus("cancelled", "open"), false);
  assert.equal(canTransitionCourseStatus("cancelled", "closed"), false);
  assert.equal(canTransitionCourseStatus("draft", "closed"), false);
  assert.equal(canTransitionCourseStatus("draft", "open"), true);
  assert.equal(canTransitionCourseStatus("open", "closed"), true);
  assert.equal(canTransitionCourseStatus("closed", "open"), true);
});
