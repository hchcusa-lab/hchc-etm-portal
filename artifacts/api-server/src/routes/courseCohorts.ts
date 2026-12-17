import { Router, type IRouter, type Request } from "express";
import rateLimit from "express-rate-limit";
import type { PortalUser } from "@workspace/db";
import {
  GetPortalCourseCohortsResponse, GetAdminCourseCohortsResponse,
  CreateCourseCohortBody, CreateCourseCohortResponse,
  UpdateCourseCohortBody, UpdateCourseCohortParams, UpdateCourseCohortResponse,
  UpdateCourseCohortStatusBody, UpdateCourseCohortStatusParams, UpdateCourseCohortStatusResponse,
  EnrollInCourseCohortParams, EnrollInCourseCohortResponse,
  CancelCourseCohortEnrollmentParams, CancelCourseCohortEnrollmentResponse,
  GetCourseCohortEnrollmentsParams, GetCourseCohortEnrollmentsResponse,
} from "@workspace/api-zod";
import { requireAdmin, requirePortalUser } from "./portal";
import { COURSE_INSTRUCTORS } from "../lib/courseCohortPolicy";
import {
  CourseCohortError, getCourseCohort, getCourseRoster, listCourseCohorts,
  saveCourseDraft, setCourseEnrollment, setCourseStatus,
} from "../lib/courseCohorts";

type AuthedRequest = Request & { portalUser?: PortalUser };
const router: IRouter = Router();
const limit = (count: number) => rateLimit({
  windowMs: 60_000, limit: count, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req: AuthedRequest) => req.portalUser!.id,
});
const reads = limit(90);
const writes = limit(20);
function hasExplicitDateTimes(body: unknown): boolean {
  if (!body || typeof body !== "object" || !("sessions" in body) || !Array.isArray(body.sessions)) return false;
  const isoWithOffset = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
  return body.sessions.every((session: unknown) => session && typeof session === "object"
    && "startsAt" in session && typeof session.startsAt === "string" && isoWithOffset.test(session.startsAt)
    && "endsAt" in session && typeof session.endsAt === "string" && isoWithOffset.test(session.endsAt));
}
for (const prefix of ["/portal/course-cohorts", "/admin/course-cohorts"]) {
  router.use(prefix, requirePortalUser, (_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store"); next();
  });
}
router.use("/admin/course-cohorts", requireAdmin);

router.get("/portal/course-cohorts", reads, async (req: AuthedRequest, res): Promise<void> => {
  res.json(GetPortalCourseCohortsResponse.parse({
    cohorts: await listCourseCohorts(req.portalUser!.id, false),
    instructors: COURSE_INSTRUCTORS, serverTime: new Date().toISOString(),
  }));
});

router.get("/admin/course-cohorts", reads, async (req: AuthedRequest, res): Promise<void> => {
  res.json(GetAdminCourseCohortsResponse.parse({
    cohorts: await listCourseCohorts(req.portalUser!.id, true),
    instructors: COURSE_INSTRUCTORS, serverTime: new Date().toISOString(),
  }));
});

router.post("/admin/course-cohorts", writes, async (req: AuthedRequest, res): Promise<void> => {
  const body = CreateCourseCohortBody.strict().safeParse(req.body);
  if (!body.success || !hasExplicitDateTimes(req.body)) { res.status(400).json({ error: "Enter a valid cohort title, instructor, timezone, and session dates with UTC or timezone offsets." }); return; }
  const id = await saveCourseDraft(req.portalUser!.id, body.data);
  req.log.info({ cohortId: id, actorUserId: req.portalUser!.id }, "Course cohort draft saved");
  res.status(201).json(CreateCourseCohortResponse.parse(await getCourseCohort(req.portalUser!.id, id, true)));
});

router.put("/admin/course-cohorts/:cohortId", writes, async (req: AuthedRequest, res): Promise<void> => {
  const params = UpdateCourseCohortParams.safeParse(req.params);
  const body = UpdateCourseCohortBody.strict().safeParse(req.body);
  if (!params.success || !body.success || !hasExplicitDateTimes(req.body)) { res.status(400).json({ error: "Enter a valid cohort ID and schedule with UTC or timezone offsets." }); return; }
  const id = await saveCourseDraft(req.portalUser!.id, body.data, params.data.cohortId);
  res.json(UpdateCourseCohortResponse.parse(await getCourseCohort(req.portalUser!.id, id, true)));
});

router.patch("/admin/course-cohorts/:cohortId/status", writes, async (req: AuthedRequest, res): Promise<void> => {
  const params = UpdateCourseCohortStatusParams.safeParse(req.params);
  const body = UpdateCourseCohortStatusBody.strict().safeParse(req.body);
  if (!params.success || !body.success) { res.status(400).json({ error: "Choose a valid cohort and enrollment status." }); return; }
  await setCourseStatus(req.portalUser!.id, params.data.cohortId, body.data.status);
  res.json(UpdateCourseCohortStatusResponse.parse(await getCourseCohort(req.portalUser!.id, params.data.cohortId, true)));
});

router.post("/portal/course-cohorts/:cohortId/enrollment", writes, async (req: AuthedRequest, res): Promise<void> => {
  const params = EnrollInCourseCohortParams.safeParse(req.params);
  if (!params.success || (req.body && Object.keys(req.body).length !== 0)) {
    res.status(400).json({ error: "Choose a valid cohort. Enrollment always uses your own portal identity." }); return;
  }
  await setCourseEnrollment(req.portalUser!.id, params.data.cohortId, true);
  res.json(EnrollInCourseCohortResponse.parse(await getCourseCohort(req.portalUser!.id, params.data.cohortId)));
});

router.delete("/portal/course-cohorts/:cohortId/enrollment", writes, async (req: AuthedRequest, res): Promise<void> => {
  const params = CancelCourseCohortEnrollmentParams.safeParse(req.params);
  if (!params.success || (req.body && Object.keys(req.body).length !== 0)) {
    res.status(400).json({ error: "Choose a valid cohort. You may only cancel your own enrollment." }); return;
  }
  await setCourseEnrollment(req.portalUser!.id, params.data.cohortId, false);
  res.json(CancelCourseCohortEnrollmentResponse.parse(await getCourseCohort(req.portalUser!.id, params.data.cohortId)));
});

router.get("/admin/course-cohorts/:cohortId/enrollments", reads, async (req: AuthedRequest, res): Promise<void> => {
  const params = GetCourseCohortEnrollmentsParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Choose a valid cohort." }); return; }
  await getCourseCohort(req.portalUser!.id, params.data.cohortId, true);
  res.json(GetCourseCohortEnrollmentsResponse.parse(await getCourseRoster(params.data.cohortId)));
});

router.use((error: unknown, req: Request, res: import("express").Response, _next: import("express").NextFunction) => {
  if (error instanceof CourseCohortError) { res.status(error.status).json({ error: error.message }); return; }
  req.log.error({ errorType: error instanceof Error ? error.name : "unknown" }, "Course enrollment request failed");
  res.status(503).json({ error: "Course enrollment is temporarily unavailable. Refresh and try again." });
});

export default router;
