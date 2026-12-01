import { Router, type IRouter, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { GetPortalCalendlyClassesResponse } from "@workspace/api-zod";
import { getCalendlyClassOfferings } from "../lib/calendly";
import { logger } from "../lib/logger";
import { requirePortalUser } from "./portal";

type AuthedRequest = Request & { portalUser?: { id: string } };
const router: IRouter = Router();
const readLimit = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: AuthedRequest) => req.portalUser?.id ?? "authenticated",
});

router.get(
  "/portal/calendly/classes",
  requirePortalUser,
  readLimit,
  async (_req: AuthedRequest, res: Response): Promise<void> => {
    try {
      const result = await getCalendlyClassOfferings();
      res.json(GetPortalCalendlyClassesResponse.parse(result));
    } catch (error) {
      logger.error(
        { error: error instanceof Error ? error.message : "unknown" },
        "Calendly class catalogue unavailable",
      );
      res
        .status(503)
        .json({
          error: "Calendly class scheduling is temporarily unavailable",
        });
    }
  },
);

export default router;
