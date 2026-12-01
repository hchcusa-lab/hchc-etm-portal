import { Router, type IRouter } from "express";
import healthRouter from "./health";
import portalRouter from "./portal";
import storageRouter from "./storage";
import departmentOperationsRouter from "./departmentOperations";
import portalContentRouter from "./portalContent";
import calendlyRouter from "./calendly";
import cprRouter from "./cpr";
import courseCohortsRouter from "./courseCohorts";

const router: IRouter = Router();

router.use(healthRouter);
router.use(portalRouter);
router.use(storageRouter);
router.use(departmentOperationsRouter);
router.use(portalContentRouter);
router.use(calendlyRouter);
router.use(cprRouter);
router.use(courseCohortsRouter);

export default router;
