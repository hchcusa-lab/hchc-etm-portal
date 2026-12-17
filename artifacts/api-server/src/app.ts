import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import router from "./routes";
import { logger } from "./lib/logger";
import { CLERK_PROXY_PATH, clerkProxyMiddleware, getClerkProxyHost } from "./middlewares/clerkProxyMiddleware";
import { applySecurityHeaders, createRequestGuards, TRUSTED_PROXY_HOPS } from "./middlewares/httpSecurity";

const app: Express = express();
app.set("trust proxy", TRUSTED_PROXY_HOPS);
app.disable("x-powered-by");
const guards = createRequestGuards();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.startsWith(CLERK_PROXY_PATH) ? CLERK_PROXY_PATH : req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(applySecurityHeaders);
// Bound work before authentication proxies, JSON parsing or downstream calls.
app.use("/api", guards.network);
app.use(CLERK_PROXY_PATH, guards.clerk, clerkProxyMiddleware());
app.use(express.json({
  limit: "100kb",
  verify(req, _res, buffer) {
    if (req.url?.split("?")[0] === "/api/integrations/resend/webhook") {
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
    }
  },
}));
app.use(express.urlencoded({ extended: true, limit: "32kb", parameterLimit: 100 }));
app.use(clerkMiddleware((req) => ({
  publishableKey: publishableKeyFromHost(getClerkProxyHost(req) ?? "", process.env.CLERK_PUBLISHABLE_KEY),
})));

app.use("/api", guards.mutations);
app.use("/api/portal/provider-summaries", guards.provider);
app.use("/api", router);
app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
  const errorType =
    typeof error === "object" && error !== null && "type" in error
      ? String(error.type)
      : "";
  if (errorType === "entity.too.large") {
    req.log.warn("Request body exceeded the allowed size");
    res.status(413).json({ error: "Request body is too large" });
    return;
  }
  if (errorType === "entity.parse.failed") {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  if (res.headersSent) { _next(error); return; }
  // Parser/auth/provider errors can contain submitted data or credentials.
  req.log.error("Unhandled request error");
  res.status(500).json({ error: "Internal server error" });
});

export default app;
