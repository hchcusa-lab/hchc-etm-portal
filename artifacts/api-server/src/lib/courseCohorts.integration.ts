// Explicit opt-in development-database verification. Creates only synthetic
// identities and removes every record it creates, including audit entries.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db, pool, portalUsersTable, courseCohortsTable, courseEnrollmentsTable, auditEventsTable } from "@workspace/db";
import { CreateCourseCohortBody, GetPortalCourseCohortsResponse, type CourseCohortInput } from "@workspace/api-zod";
import {
  CourseCohortError, getCourseCohort, listCourseCohorts,
  saveCourseDraft, setCourseEnrollment, setCourseStatus,
} from "./courseCohorts";

if (process.env.NODE_ENV === "production") throw new Error("Synthetic booking checks must not run in production.");

test("native Provider and consultation bookings preserve capacity and host availability", { timeout: 45_000 }, async () => {
  const run = randomUUID();
  const userIds: string[] = [];
  const cohortIds: string[] = [];
  const conflict = (error: unknown) => error instanceof CourseCohortError && error.status === 409;
  const input = (slug: CourseCohortInput["offeringSlug"], day: number): CourseCohortInput => {
    const startsAt = new Date(Date.UTC(2090, 0, day, 16));
    const minutes = slug === "cna-consultation" ? 30 : 360;
    return {
      title: `Synthetic booking verification ${run}`,
      offeringSlug: slug, timezone: "America/Denver", instructorId: "faith-abulu",
      sessions: [{ startsAt, endsAt: new Date(+startsAt + minutes * 60_000), kind: "class", location: "Synthetic training room" }],
    };
  };
  try {
    for (let i = 0; i < 10; i++) {
      const [user] = await db.insert(portalUsersTable).values({
        clerkUserId: `synthetic_booking_${run}_${i}`,
        verifiedEmail: `synthetic-booking-${run}-${i}@example.com`,
        role: i === 0 ? "admin" : "etm", status: "active",
      }).returning({ id: portalUsersTable.id });
      userIds.push(user.id);
    }
    const admin = userIds[0];
    const create = async (data: CourseCohortInput) => {
      const id = await saveCourseDraft(admin, data);
      cohortIds.push(id);
      return id;
    };

    const provider = await create(input("cpr-bls-provider", 1));
    assert.equal((await getCourseCohort(admin, provider, true)).capacity, 8);
    assert.equal((await listCourseCohorts(userIds[1], false)).some(c => c.id === provider), false);
    await setCourseStatus(admin, provider, "open");
    const seatRace = await Promise.allSettled(userIds.slice(1).map(id => setCourseEnrollment(id, provider, true)));
    assert.equal(seatRace.filter(r => r.status === "fulfilled").length, 8);
    assert.equal(seatRace.filter(r => r.status === "rejected" && conflict(r.reason)).length, 1);
    const providerWinner = userIds[seatRace.findIndex(r => r.status === "fulfilled") + 1];
    assert.equal((await getCourseCohort(userIds[1], provider)).activeEnrollmentCount, 8);

    const consult = await create(input("cna-consultation", 2));
    assert.equal((await getCourseCohort(admin, consult, true)).capacity, 1);
    await setCourseStatus(admin, consult, "open");
    const consultationRace = await Promise.allSettled(userIds.slice(1, 3).map(id => setCourseEnrollment(id, consult, true)));
    assert.equal(consultationRace.filter(r => r.status === "fulfilled").length, 1);
    assert.equal(consultationRace.filter(r => r.status === "rejected" && conflict(r.reason)).length, 1);
    const winner = userIds[consultationRace[0].status === "fulfilled" ? 1 : 2];
    const other = userIds[consultationRace[0].status === "fulfilled" ? 2 : 1];
    await setCourseEnrollment(winner, consult, true);
    const confirmed = await getCourseCohort(winner, consult);
    assert.equal(confirmed.activeEnrollmentCount, 1);
    assert.equal(confirmed.myEnrollment?.status, "active");
    assert.equal((await getCourseCohort(other, consult)).myEnrollment, null);
    GetPortalCourseCohortsResponse.parse({ cohorts: [confirmed], instructors: [], serverTime: new Date() });
    await setCourseEnrollment(winner, consult, false);
    assert.equal((await getCourseCohort(winner, consult)).activeEnrollmentCount, 0);
    await setCourseEnrollment(other, consult, true);
    assert.equal((await getCourseCohort(other, consult)).myEnrollment?.status, "active");

    // A draft can change offerings, but its capacity is always server-derived.
    const changeable = await create(input("cpr-bls-provider", 3));
    await saveCourseDraft(admin, input("cna-consultation", 3), changeable);
    assert.equal((await getCourseCohort(admin, changeable, true)).capacity, 1);
    assert.equal(CreateCourseCohortBody.strict().safeParse({ ...input("cna-consultation", 4), capacity: 8 }).success, false);
    const invalid = input("cna-consultation", 4);
    invalid.sessions[0].endsAt = new Date(+invalid.sessions[0].startsAt + 15 * 60_000);
    await assert.rejects(saveCourseDraft(admin, invalid), e => e instanceof CourseCohortError && e.status === 400);

    // Closing registration must not free the instructor while class still takes place.
    const overlapping = await create(input("cna-consultation", 1));
    await assert.rejects(setCourseStatus(admin, overlapping, "open"), conflict);
    await setCourseStatus(admin, provider, "closed");
    await assert.rejects(setCourseStatus(admin, overlapping, "open"), conflict);
    await setCourseStatus(admin, provider, "cancelled");
    const released = await getCourseCohort(providerWinner, provider);
    assert.equal(released.activeEnrollmentCount, 0);
    const activeRows = await db.select({ id: courseEnrollmentsTable.id }).from(courseEnrollmentsTable)
      .where(and(eq(courseEnrollmentsTable.cohortId, provider), eq(courseEnrollmentsTable.status, "active")));
    assert.equal(activeRows.length, 0);
    await setCourseStatus(admin, overlapping, "open");
    await assert.rejects(setCourseStatus(admin, provider, "open"), conflict);

    const raceA = await create(input("cna-consultation", 5));
    const raceB = await create(input("cpr-bls-provider", 5));
    const hostRace = await Promise.allSettled([raceA, raceB].map(id => setCourseStatus(admin, id, "open")));
    assert.equal(hostRace.filter(r => r.status === "fulfilled").length, 1);
    assert.equal(hostRace.filter(r => r.status === "rejected" && conflict(r.reason)).length, 1);
  } finally {
    // IDs are captured from this run only; never delete by a broad title/email prefix.
    if (cohortIds.length) {
      await db.delete(auditEventsTable).where(inArray(auditEventsTable.entityId, cohortIds));
      await db.delete(courseEnrollmentsTable).where(inArray(courseEnrollmentsTable.cohortId, cohortIds));
      await db.delete(courseCohortsTable).where(inArray(courseCohortsTable.id, cohortIds));
    }
    if (userIds.length) await db.delete(portalUsersTable).where(inArray(portalUsersTable.id, userIds));
    await pool.end();
  }
});
