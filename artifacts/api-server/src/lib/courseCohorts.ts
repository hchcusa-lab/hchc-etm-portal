import { and, asc, count, eq, ne, or, sql } from "drizzle-orm";
import {
  db, courseCohortsTable, courseEnrollmentsTable, auditEventsTable,
  portalUsersTable, profilesTable,
} from "@workspace/db";
import type { CourseCohortInput } from "@workspace/api-zod";
import {
  canTransitionCourseStatus, courseCapacity, courseHasStarted,
  normalizeCourseInput, validateCourseSchedule,
} from "./courseCohortPolicy";

export class CourseCohortError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function listCourseCohorts(userId: string, admin: boolean, id?: string) {
  const rows = await db.select({
    cohort: courseCohortsTable,
    enrollment: courseEnrollmentsTable,
    activeCount: sql<number>`(select count(*)::int from course_enrollments ce
      where ce.cohort_id = ${courseCohortsTable.id} and ce.status = 'active')`,
  }).from(courseCohortsTable)
    .leftJoin(courseEnrollmentsTable, and(
      eq(courseEnrollmentsTable.cohortId, courseCohortsTable.id),
      eq(courseEnrollmentsTable.userId, userId),
    ))
    .where(and(
      id ? eq(courseCohortsTable.id, id) : undefined,
      admin ? undefined : and(
        ne(courseCohortsTable.status, "draft"),
        or(ne(courseCohortsTable.status, "cancelled"), eq(courseEnrollmentsTable.userId, userId)),
      ),
    ))
    .orderBy(asc(courseCohortsTable.createdAt)).limit(201);
  if (rows.length > 200) throw new CourseCohortError(422, "Too many cohorts to display. Contact training staff.");
  return rows.map(({ cohort, enrollment, activeCount }) => ({
    id: cohort.id, title: cohort.title, offeringSlug: cohort.offeringSlug,
    timezone: cohort.timezone, instructorId: cohort.instructorId, sessions: cohort.sessions,
    status: cohort.status, capacity: cohort.capacity, activeEnrollmentCount: Number(activeCount),
    myEnrollment: enrollment ? {
      id: enrollment.id, status: enrollment.status, createdAt: enrollment.createdAt.toISOString(),
    } : null,
  }));
}

export async function getCourseCohort(userId: string, id: string, admin = false) {
  const [cohort] = await listCourseCohorts(userId, admin, id);
  if (!cohort) throw new CourseCohortError(404, "Course cohort not found.");
  return cohort;
}

export async function saveCourseDraft(actorUserId: string, raw: CourseCohortInput, id?: string) {
  const isUpdate = Boolean(id);
  const error = validateCourseSchedule(raw);
  if (error) throw new CourseCohortError(400, error);
  const input = { ...normalizeCourseInput(raw), capacity: courseCapacity(raw.offeringSlug) };
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local lock_timeout = '5s'`);
    await tx.execute(sql`set local statement_timeout = '10s'`);
    if (id) {
      const [before] = await tx.select().from(courseCohortsTable).where(eq(courseCohortsTable.id, id)).for("update");
      if (!before) throw new CourseCohortError(404, "Course cohort not found.");
      if (before.status !== "draft") throw new CourseCohortError(409, "Only draft schedules may be edited. Cancel this cohort and create a replacement if dates must change.");
      await tx.update(courseCohortsTable).set(input).where(eq(courseCohortsTable.id, id));
    } else {
      const [created] = await tx.insert(courseCohortsTable).values({
        ...input, status: "draft", createdByUserId: actorUserId,
      }).returning({ id: courseCohortsTable.id });
      id = created.id;
    }
    await tx.insert(auditEventsTable).values({
      actorUserId, action: isUpdate ? "course_cohort_draft_saved" : "course_cohort_created",
      entityType: "course_cohort", entityId: id,
      metadata: { offeringSlug: input.offeringSlug, sessionCount: input.sessions.length },
    });
    return id!;
  });
}

export async function setCourseStatus(actorUserId: string, id: string, status: "open" | "closed" | "cancelled") {
  await db.transaction(async (tx) => {
    await tx.execute(sql`set local lock_timeout = '5s'`);
    await tx.execute(sql`set local statement_timeout = '10s'`);
    const [before] = await tx.select().from(courseCohortsTable).where(eq(courseCohortsTable.id, id)).for("update");
    if (!before) throw new CourseCohortError(404, "Course cohort not found.");
    if (!canTransitionCourseStatus(before.status, status)) throw new CourseCohortError(409, "This cohort cannot make that status change. Cancelled cohorts cannot reopen.");
    if (status === "open") {
      const error = validateCourseSchedule(before, true);
      if (error) throw new CourseCohortError(409, error);
      // Serialize openings for one host across all offerings, not just one cohort.
      // A closed cohort still takes place and must continue blocking its host.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('course-host'), hashtext(${before.instructorId}))`);
      const [conflict] = await tx.select({ id: courseCohortsTable.id }).from(courseCohortsTable).where(and(
        ne(courseCohortsTable.id, id),
        eq(courseCohortsTable.instructorId, before.instructorId),
        or(eq(courseCohortsTable.status, "open"), eq(courseCohortsTable.status, "closed")),
        sql`exists (
          select 1 from jsonb_array_elements(${courseCohortsTable.sessions}) occupied,
            jsonb_array_elements(${JSON.stringify(before.sessions)}::jsonb) proposed
          where (occupied->>'startsAt')::timestamptz < (proposed->>'endsAt')::timestamptz
            and (proposed->>'startsAt')::timestamptz < (occupied->>'endsAt')::timestamptz
        )`,
      )).limit(1);
      if (conflict) throw new CourseCohortError(409, "This instructor already has a class or consultation during these times. Choose another instructor or schedule.");
    }
    if (before.status === status) return;
    const released = status === "cancelled"
      ? await tx.update(courseEnrollmentsTable).set({ status: "cancelled" })
        .where(and(eq(courseEnrollmentsTable.cohortId, id), eq(courseEnrollmentsTable.status, "active")))
        .returning({ id: courseEnrollmentsTable.id })
      : [];
    await tx.update(courseCohortsTable).set({ status }).where(eq(courseCohortsTable.id, id));
    await tx.insert(auditEventsTable).values({
      actorUserId, action: "course_cohort_status_changed", entityType: "course_cohort", entityId: id,
      metadata: { before: before.status, after: status, seatsReleased: released.length },
    });
  });
}

// Every seat-changing operation (including re-enrollment and cancellation)
// takes the SAME cohort row lock before reading the active seat count.
export async function setCourseEnrollment(userId: string, cohortId: string, enroll: boolean) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`set local lock_timeout = '5s'`);
    await tx.execute(sql`set local statement_timeout = '10s'`);
    const [cohort] = await tx.select().from(courseCohortsTable).where(eq(courseCohortsTable.id, cohortId)).for("update");
    if (!cohort || cohort.status === "draft") throw new CourseCohortError(404, "Course cohort not found.");
    const [mine] = await tx.select().from(courseEnrollmentsTable).where(and(
      eq(courseEnrollmentsTable.cohortId, cohortId), eq(courseEnrollmentsTable.userId, userId),
    ));
    if (enroll) {
      if (cohort.status === "cancelled") throw new CourseCohortError(409, "This course has been cancelled.");
      if (mine?.status === "active") return; // Idempotent retries never consume another seat.
      if (cohort.status !== "open" || courseHasStarted(cohort.sessions)) throw new CourseCohortError(409, "Enrollment is closed or this course has already started.");
      const error = validateCourseSchedule(cohort, true);
      if (error) throw new CourseCohortError(409, error);
      const [used] = await tx.select({ count: count() }).from(courseEnrollmentsTable).where(and(
        eq(courseEnrollmentsTable.cohortId, cohortId), eq(courseEnrollmentsTable.status, "active"),
      ));
      if (Number(used.count) >= cohort.capacity) throw new CourseCohortError(409,
        cohort.capacity === 1 ? "This consultation is already booked." : `This course is full. All ${cohort.capacity} seats are reserved.`);
      if (mine) {
        await tx.update(courseEnrollmentsTable).set({ status: "active" }).where(eq(courseEnrollmentsTable.id, mine.id));
      } else {
        await tx.insert(courseEnrollmentsTable).values({ cohortId, userId, status: "active" });
      }
    } else {
      if (!mine || mine.status === "cancelled") return;
      if (cohort.status !== "cancelled" && courseHasStarted(cohort.sessions)) {
        throw new CourseCohortError(409, "This course has started. Contact training staff about cancellation.");
      }
      await tx.update(courseEnrollmentsTable).set({ status: "cancelled" }).where(eq(courseEnrollmentsTable.id, mine.id));
    }
    await tx.insert(auditEventsTable).values({
      actorUserId: userId, action: enroll ? "course_enrollment_reserved" : "course_enrollment_cancelled",
      entityType: "course_cohort", entityId: cohortId, metadata: { reservesAllCourseDays: true },
    });
  });
}

export async function getCourseRoster(cohortId: string) {
  const rows = await db.select({
    id: courseEnrollmentsTable.id, status: courseEnrollmentsTable.status,
    createdAt: courseEnrollmentsTable.createdAt,
    memberName: profilesTable.displayName,
    memberEmail: portalUsersTable.verifiedEmail,
  }).from(courseEnrollmentsTable)
    .innerJoin(portalUsersTable, eq(portalUsersTable.id, courseEnrollmentsTable.userId))
    .leftJoin(profilesTable, eq(profilesTable.userId, portalUsersTable.id))
    .where(eq(courseEnrollmentsTable.cohortId, cohortId))
    .orderBy(asc(courseEnrollmentsTable.createdAt)).limit(1001);
  if (rows.length > 1000) throw new CourseCohortError(422, "Too many enrollment records to display. Contact training staff.");
  return rows.map((row) => ({ ...row, memberName: row.memberName || "Portal member", createdAt: row.createdAt.toISOString() }));
}
