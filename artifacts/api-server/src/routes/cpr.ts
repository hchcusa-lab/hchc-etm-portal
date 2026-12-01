import { Router, type IRouter, type Request } from "express";
import rateLimit from "express-rate-limit";
import { desc, eq } from "drizzle-orm";
import { db, cprClassSignupsTable, auditEventsTable, type CprSignup, type PortalUser } from "@workspace/db";
import {
  CreateCprSignupBody, CreateCprSignupResponse, UpdateCprSignupBody, UpdateCprSignupParams,
  UpdateCprSignupResponse, GetAllCprSignupsResponse, GetMyCprSignupsResponse, GetCprSessionsResponse,
} from "@workspace/api-zod";
import { requireAdmin, requirePortalUser } from "./portal";
import { CPR_SESSIONS, CPR_LATE_PRICES, cprPrice, csvCell, denverDate } from "../lib/cprPolicy";
import { EmailDeliveryError, sendCprRegistrationEmail } from "../lib/emailDelivery";

type AuthedRequest = Request & { portalUser?: PortalUser };
const router: IRouter = Router();
const limit = (count: number, windowMs = 60_000) => rateLimit({
  windowMs, limit: count, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req: AuthedRequest) => req.portalUser!.id,
});
const reads = limit(60);
const writes = limit(12, 60 * 60_000);
const edits = limit(120);

function serialize(signup: CprSignup) {
  return { ...signup, created_at: signup.created_at.toISOString(), updated_at: signup.updated_at.toISOString() };
}

router.use("/cpr-sessions", requirePortalUser, reads);
router.use("/cpr-signups", requirePortalUser);
router.use("/cpr-signups", (_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

router.get("/cpr-sessions", (req: AuthedRequest, res): void => {
  res.setHeader("Cache-Control", "private, no-store");
  const now = new Date();
  res.json(GetCprSessionsResponse.parse({
    today: denverDate(now),
    canAdmin: req.portalUser!.role === "admin",
    sessions: CPR_SESSIONS.map((s) => ({
      ...s, prices: Object.fromEntries(Object.keys(CPR_LATE_PRICES).map((type) => [
        type, cprPrice(s.id, type as keyof typeof CPR_LATE_PRICES, now).price,
      ])),
    })),
  }));
});

router.get("/cpr-signups/me", reads, async (req: AuthedRequest, res): Promise<void> => {
  const rows = await db.select().from(cprClassSignupsTable)
    .where(eq(cprClassSignupsTable.user_id, req.portalUser!.id))
    .orderBy(desc(cprClassSignupsTable.created_at));
  res.json(GetMyCprSignupsResponse.parse(rows.map(serialize)));
});

router.get("/cpr-signups", requireAdmin, reads, async (_req, res): Promise<void> => {
  const rows = await db.select().from(cprClassSignupsTable).orderBy(desc(cprClassSignupsTable.created_at)).limit(10_001);
  if (rows.length > 10_000) {
    res.status(422).json({ error: "Too many registrations to display. Contact support for an export." });
    return;
  }
  res.json(GetAllCprSignupsResponse.parse(rows.map(serialize)));
});

router.get("/cpr-signups/export", requireAdmin, reads, async (req: AuthedRequest, res): Promise<void> => {
  const rows = await db.select().from(cprClassSignupsTable).orderBy(desc(cprClassSignupsTable.created_at)).limit(10_001);
  if (rows.length > 10_000) {
    res.status(422).json({ error: "Too many registrations to export at once. Contact support." });
    return;
  }
  const columns = ["name", "credentials", "email", "phone", "type", "session_id", "rsvp_date", "price",
    "paid", "attended_fri", "attended_sat", "attended_sun", "certified", "notes"] as const;
  await db.insert(auditEventsTable).values({
    actorUserId: req.portalUser!.id, action: "cpr_signups_exported", entityType: "cpr_signup",
    metadata: { count: rows.length },
  });
  res.type("text/csv").attachment("cpr_signups_2027.csv").send(
    "\uFEFF" + [columns.join(","), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(","))].join("\r\n"),
  );
});

router.post("/cpr-signups", writes, async (req: AuthedRequest, res): Promise<void> => {
  const body = CreateCprSignupBody.strict().safeParse(req.body);
  if (!body.success || !body.data.name.trim() || /[\r\n\u0000-\u001f\u007f]/.test(body.data.email)) {
    res.status(400).json({ error: "Enter a valid session, name, email, phone and registration type." });
    return;
  }
  const owned = cprPrice(body.data.session_id, body.data.type);
  // ON CONFLICT is race-safe; email is sent only by the request that acquired the seat.
  const signup = await db.transaction(async (tx) => {
    const [created] = await tx.insert(cprClassSignupsTable).values({
      ...body.data, name: body.data.name.trim(), credentials: body.data.credentials.trim(),
      email: body.data.email.trim().toLowerCase(), phone: body.data.phone.trim(),
      user_id: req.portalUser!.id, ...owned,
    }).onConflictDoNothing({ target: [cprClassSignupsTable.user_id, cprClassSignupsTable.session_id] }).returning();
    if (created) await tx.insert(auditEventsTable).values({
      actorUserId: req.portalUser!.id, action: "cpr_signup_created", entityType: "cpr_signup",
      entityId: created.id, metadata: { sessionId: created.session_id, price: created.price },
    });
    return created;
  });
  if (!signup) {
    res.status(409).json({ error: "You already have a seat reserved for this session." });
    return;
  }
  const session = CPR_SESSIONS.find((s) => s.id === signup.session_id)!;
  const price = signup.price === 0 ? "Free" : `$${signup.price.toLocaleString("en-US")}`;
  const summary = `CPR Instructor Class 2027\n${session.state} · ${session.dates}\nRSVP date: ${signup.rsvp_date} (America/Denver)\nPrice: ${price}\nAlignment with the HCHC Inc Training Site is mandatory.\nQuestions: info@hchcusa.com\nReference: ${signup.id}`;
  const statuses = await Promise.all([
    { field: "confirmation_sent" as const, to: signup.email, subject: "Your CPR Instructor Class seat is reserved", text: `Your seat is reserved.\n\n${summary}` },
    { field: "notice_sent" as const, to: "info@hchcusa.com", subject: `New CPR Instructor Class RSVP — ${session.state}`, text: `${summary}\nRegistrant: ${signup.name}\nCredentials: ${signup.credentials}\nEmail: ${signup.email}\nPhone: ${signup.phone}\nType: ${signup.type}` },
  ].map(async (mail) => {
    try {
      await sendCprRegistrationEmail({ ...mail, idempotencyKey: `cpr-${signup.id}-${mail.field}` });
      return { field: mail.field, sent: true };
    } catch (error) {
      req.log.warn({
        signupId: signup.id, notification: mail.field,
        code: error instanceof EmailDeliveryError ? error.code : "delivery_unavailable",
      }, "CPR registration saved; email delivery failed");
      return { field: mail.field, sent: false };
    }
  }));
  for (const status of statuses) signup[status.field] = status.sent;
  const [saved] = await db.update(cprClassSignupsTable)
    .set({ confirmation_sent: signup.confirmation_sent, notice_sent: signup.notice_sent })
    .where(eq(cprClassSignupsTable.id, signup.id)).returning();
  req.log.info({ signupId: signup.id }, "CPR seat reserved");
  res.status(201).json(CreateCprSignupResponse.parse(serialize(saved)));
});

router.patch("/cpr-signups/:id", requireAdmin, edits, async (req: AuthedRequest, res): Promise<void> => {
  const params = UpdateCprSignupParams.safeParse(req.params);
  const body = UpdateCprSignupBody.strict().safeParse(req.body);
  if (!params.success || !body.success || Object.keys(body.data).length === 0) {
    res.status(400).json({ error: "Provide a valid registration ID and allowed update fields." });
    return;
  }
  const updated = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(cprClassSignupsTable).where(eq(cprClassSignupsTable.id, params.data.id)).for("update");
    if (!before) return null;
    const [after] = await tx.update(cprClassSignupsTable).set(body.data)
      .where(eq(cprClassSignupsTable.id, before.id)).returning();
    const changes = Object.fromEntries(Object.keys(body.data).map((key) => {
      const field = key as keyof typeof body.data;
      // Notes can contain personal information: audit that they changed, not their content.
      return [field, field === "notes" ? { changed: true } : { before: before[field], after: after[field] }];
    }));
    await tx.insert(auditEventsTable).values({
      actorUserId: req.portalUser!.id, action: "cpr_signup_updated", entityType: "cpr_signup",
      entityId: before.id, metadata: { changes },
    });
    return after;
  });
  if (!updated) { res.status(404).json({ error: "Registration not found" }); return; }
  req.log.info({ signupId: updated.id, actorUserId: req.portalUser!.id }, "CPR registration updated");
  res.json(UpdateCprSignupResponse.parse(serialize(updated)));
});

// Domain errors are logged without bodies or personal details.
router.use((error: unknown, req: Request, res: import("express").Response, _next: import("express").NextFunction) => {
  req.log.error({ errorType: error instanceof Error ? error.name : "unknown" }, "CPR request failed");
  res.status(503).json({ error: "CPR registration is temporarily unavailable. Please refresh and try again." });
});

export default router;
