import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { Router, type IRouter, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import {
  GetPortalAnnouncementsResponse,
  GetPortalMeetingsResponse,
  GetPortalOpportunitiesResponse,
  GetPortalTrainingResponse,
  MarkPortalAnnouncementReadParams,
  MarkPortalAnnouncementReadResponse,
  UpdatePortalMeetingRsvpBody,
  UpdatePortalMeetingRsvpParams,
  UpdatePortalMeetingRsvpResponse,
  UpdatePortalOpportunityApplicationBody,
  UpdatePortalOpportunityApplicationParams,
  UpdatePortalOpportunityApplicationResponse,
  UpdatePortalTrainingProgressBody,
  UpdatePortalTrainingProgressParams,
  UpdatePortalTrainingProgressResponse,
} from "@workspace/api-zod";
import {
  announcementReadsTable,
  auditEventsTable,
  db,
  meetingRsvpsTable,
  opportunityApplicationsTable,
  portalAnnouncementsTable,
  portalMeetingsTable,
  portalOpportunitiesTable,
  portalUsersTable,
  trainingCoursesTable,
  trainingProgressTable,
} from "@workspace/db";
import { requirePortalUser } from "./portal";

type AuthedRequest = Request & {
  portalUser?: typeof portalUsersTable.$inferSelect;
};
const router: IRouter = Router();
const mutations = rateLimit({
  windowMs: 60_000,
  limit: 90,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: AuthedRequest) => req.portalUser?.id ?? "authenticated",
});

async function trainingView(userId: string, courseId?: string) {
  const rows = await db
    .select({
      course: trainingCoursesTable,
      progress: trainingProgressTable,
    })
    .from(trainingCoursesTable)
    .leftJoin(
      trainingProgressTable,
      and(
        eq(trainingProgressTable.courseId, trainingCoursesTable.id),
        eq(trainingProgressTable.userId, userId),
      ),
    )
    .where(
      courseId
        ? and(
            eq(trainingCoursesTable.id, courseId),
            eq(trainingCoursesTable.active, true),
          )
        : eq(trainingCoursesTable.active, true),
    )
    .orderBy(asc(trainingCoursesTable.sortOrder))
    .limit(100);
  return rows.map(({ course, progress }) => ({
    id: course.id,
    slug: course.slug,
    title: course.title,
    description: course.description,
    category: course.category,
    durationMinutes: course.durationMinutes,
    required: course.required,
    status: progress?.status ?? "not_started",
    startedAt: progress?.startedAt ?? null,
    completedAt: progress?.completedAt ?? null,
  }));
}

async function meetingView(userId: string, meetingId?: string) {
  const horizon = new Date();
  horizon.setUTCDate(horizon.getUTCDate() + 180);
  const rows = await db
    .select({
      meeting: portalMeetingsTable,
      rsvp: meetingRsvpsTable,
    })
    .from(portalMeetingsTable)
    .leftJoin(
      meetingRsvpsTable,
      and(
        eq(meetingRsvpsTable.meetingId, portalMeetingsTable.id),
        eq(meetingRsvpsTable.userId, userId),
      ),
    )
    .where(
      meetingId
        ? and(
            eq(portalMeetingsTable.id, meetingId),
            eq(portalMeetingsTable.active, true),
          )
        : and(
            eq(portalMeetingsTable.active, true),
            gte(portalMeetingsTable.endsAt, new Date()),
            lte(portalMeetingsTable.startsAt, horizon),
          ),
    )
    .orderBy(asc(portalMeetingsTable.startsAt))
    .limit(100);
  return rows.map(({ meeting, rsvp }) => ({
    id: meeting.id,
    slug: meeting.slug,
    title: meeting.title,
    description: meeting.description,
    category: meeting.category,
    location: meeting.location,
    startsAt: meeting.startsAt,
    endsAt: meeting.endsAt,
    rsvpStatus: rsvp?.status ?? null,
  }));
}

async function announcementView(userId: string, announcementId?: string) {
  const rows = await db
    .select({
      announcement: portalAnnouncementsTable,
      read: announcementReadsTable,
    })
    .from(portalAnnouncementsTable)
    .leftJoin(
      announcementReadsTable,
      and(
        eq(announcementReadsTable.announcementId, portalAnnouncementsTable.id),
        eq(announcementReadsTable.userId, userId),
      ),
    )
    .where(
      announcementId
        ? and(
            eq(portalAnnouncementsTable.id, announcementId),
            eq(portalAnnouncementsTable.active, true),
          )
        : eq(portalAnnouncementsTable.active, true),
    )
    .orderBy(desc(portalAnnouncementsTable.publishedAt))
    .limit(100);
  return rows.map(({ announcement, read }) => ({
    id: announcement.id,
    slug: announcement.slug,
    title: announcement.title,
    body: announcement.body,
    category: announcement.category,
    publishedAt: announcement.publishedAt,
    read: Boolean(read),
  }));
}

async function opportunityView(userId: string, opportunityId?: string) {
  const rows = await db
    .select({
      opportunity: portalOpportunitiesTable,
      application: opportunityApplicationsTable,
    })
    .from(portalOpportunitiesTable)
    .leftJoin(
      opportunityApplicationsTable,
      and(
        eq(
          opportunityApplicationsTable.opportunityId,
          portalOpportunitiesTable.id,
        ),
        eq(opportunityApplicationsTable.userId, userId),
      ),
    )
    .where(
      opportunityId
        ? eq(portalOpportunitiesTable.id, opportunityId)
        : eq(portalOpportunitiesTable.status, "open"),
    )
    .orderBy(asc(portalOpportunitiesTable.closesAt))
    .limit(100);
  return rows.map(({ opportunity, application }) => ({
    id: opportunity.id,
    slug: opportunity.slug,
    title: opportunity.title,
    description: opportunity.description,
    department: opportunity.department,
    location: opportunity.location,
    closesAt: opportunity.closesAt,
    status: opportunity.status,
    applicationStatus: application?.status ?? null,
    applicationNote: application?.note ?? null,
  }));
}

router.get(
  "/portal/training",
  requirePortalUser,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    res.json(
      GetPortalTrainingResponse.parse(await trainingView(req.portalUser!.id)),
    );
  },
);

router.patch(
  "/portal/training/:courseId",
  requirePortalUser,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = UpdatePortalTrainingProgressParams.safeParse(req.params);
    const body = UpdatePortalTrainingProgressBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "Invalid training progress update" });
      return;
    }
    const [course] = await db
      .select({ id: trainingCoursesTable.id })
      .from(trainingCoursesTable)
      .where(
        and(
          eq(trainingCoursesTable.id, params.data.courseId),
          eq(trainingCoursesTable.active, true),
        ),
      )
      .limit(1);
    if (!course) {
      res.status(404).json({ error: "Training course not found" });
      return;
    }
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .insert(trainingProgressTable)
        .values({
          courseId: course.id,
          userId: req.portalUser!.id,
          status: body.data.status,
          startedAt: body.data.status === "not_started" ? null : now,
          completedAt: body.data.status === "completed" ? now : null,
        })
        .onConflictDoUpdate({
          target: [
            trainingProgressTable.courseId,
            trainingProgressTable.userId,
          ],
          set: {
            status: body.data.status,
            startedAt: body.data.status === "not_started" ? null : now,
            completedAt: body.data.status === "completed" ? now : null,
            updatedAt: now,
          },
        });
      await tx.insert(auditEventsTable).values({
        actorUserId: req.portalUser!.id,
        action: "training_progress_updated",
        entityType: "training_course",
        entityId: course.id,
        metadata: { source: "native_portal" },
      });
    });
    const [view] = await trainingView(req.portalUser!.id, course.id);
    res.json(UpdatePortalTrainingProgressResponse.parse(view));
  },
);

router.get(
  "/portal/meetings",
  requirePortalUser,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    res.json(
      GetPortalMeetingsResponse.parse(await meetingView(req.portalUser!.id)),
    );
  },
);

router.patch(
  "/portal/meetings/:meetingId/rsvp",
  requirePortalUser,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = UpdatePortalMeetingRsvpParams.safeParse(req.params);
    const body = UpdatePortalMeetingRsvpBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "Invalid meeting RSVP" });
      return;
    }
    const [meeting] = await db
      .select({
        id: portalMeetingsTable.id,
        endsAt: portalMeetingsTable.endsAt,
      })
      .from(portalMeetingsTable)
      .where(
        and(
          eq(portalMeetingsTable.id, params.data.meetingId),
          eq(portalMeetingsTable.active, true),
        ),
      )
      .limit(1);
    if (!meeting || meeting.endsAt <= new Date()) {
      res
        .status(meeting ? 409 : 404)
        .json({
          error: meeting ? "This meeting has ended" : "Meeting not found",
        });
      return;
    }
    await db.transaction(async (tx) => {
      await tx
        .insert(meetingRsvpsTable)
        .values({
          meetingId: meeting.id,
          userId: req.portalUser!.id,
          status: body.data.status,
        })
        .onConflictDoUpdate({
          target: [meetingRsvpsTable.meetingId, meetingRsvpsTable.userId],
          set: { status: body.data.status, updatedAt: new Date() },
        });
      await tx.insert(auditEventsTable).values({
        actorUserId: req.portalUser!.id,
        action: "meeting_rsvp_updated",
        entityType: "portal_meeting",
        entityId: meeting.id,
        metadata: { source: "native_portal" },
      });
    });
    const [view] = await meetingView(req.portalUser!.id, meeting.id);
    res.json(UpdatePortalMeetingRsvpResponse.parse(view));
  },
);

router.get(
  "/portal/announcements",
  requirePortalUser,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    res.json(
      GetPortalAnnouncementsResponse.parse(
        await announcementView(req.portalUser!.id),
      ),
    );
  },
);

router.post(
  "/portal/announcements/:announcementId/read",
  requirePortalUser,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = MarkPortalAnnouncementReadParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "Invalid announcement" });
      return;
    }
    const [announcement] = await db
      .select({ id: portalAnnouncementsTable.id })
      .from(portalAnnouncementsTable)
      .where(
        and(
          eq(portalAnnouncementsTable.id, params.data.announcementId),
          eq(portalAnnouncementsTable.active, true),
        ),
      )
      .limit(1);
    if (!announcement) {
      res.status(404).json({ error: "Announcement not found" });
      return;
    }
    await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(announcementReadsTable)
        .values({
          announcementId: announcement.id,
          userId: req.portalUser!.id,
        })
        .onConflictDoNothing()
        .returning({ id: announcementReadsTable.id });
      if (inserted.length > 0) {
        await tx.insert(auditEventsTable).values({
          actorUserId: req.portalUser!.id,
          action: "announcement_marked_read",
          entityType: "portal_announcement",
          entityId: announcement.id,
          metadata: { source: "native_portal" },
        });
      }
    });
    const [view] = await announcementView(req.portalUser!.id, announcement.id);
    res.json(MarkPortalAnnouncementReadResponse.parse(view));
  },
);

router.get(
  "/portal/opportunities",
  requirePortalUser,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    res.json(
      GetPortalOpportunitiesResponse.parse(
        await opportunityView(req.portalUser!.id),
      ),
    );
  },
);

router.patch(
  "/portal/opportunities/:opportunityId/application",
  requirePortalUser,
  mutations,
  async (req: AuthedRequest, res: Response): Promise<void> => {
    const params = UpdatePortalOpportunityApplicationParams.safeParse(
      req.params,
    );
    const body = UpdatePortalOpportunityApplicationBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: "Invalid opportunity application" });
      return;
    }
    const [opportunity] = await db
      .select({
        id: portalOpportunitiesTable.id,
        status: portalOpportunitiesTable.status,
        closesAt: portalOpportunitiesTable.closesAt,
      })
      .from(portalOpportunitiesTable)
      .where(eq(portalOpportunitiesTable.id, params.data.opportunityId))
      .limit(1);
    if (
      !opportunity ||
      opportunity.status !== "open" ||
      (opportunity.closesAt && opportunity.closesAt < new Date())
    ) {
      res
        .status(409)
        .json({
          error: "This opportunity is no longer accepting applications",
        });
      return;
    }
    await db.transaction(async (tx) => {
      await tx
        .insert(opportunityApplicationsTable)
        .values({
          opportunityId: opportunity.id,
          userId: req.portalUser!.id,
          status: body.data.status,
          note: body.data.note?.trim() || null,
        })
        .onConflictDoUpdate({
          target: [
            opportunityApplicationsTable.opportunityId,
            opportunityApplicationsTable.userId,
          ],
          set: {
            status: body.data.status,
            note: body.data.note?.trim() || null,
            updatedAt: new Date(),
          },
        });
      await tx.insert(auditEventsTable).values({
        actorUserId: req.portalUser!.id,
        action: "opportunity_application_updated",
        entityType: "portal_opportunity",
        entityId: opportunity.id,
        metadata: { source: "native_portal" },
      });
    });
    const [view] = await opportunityView(req.portalUser!.id, opportunity.id);
    res.json(UpdatePortalOpportunityApplicationResponse.parse(view));
  },
);

export default router;
