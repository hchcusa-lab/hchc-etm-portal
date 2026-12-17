import type { Request, RequestHandler } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { getAuth } from "@clerk/express";
import { securityHeaders } from "../../../../scripts/http-security.mjs";

// Replit's managed ingress appends its observed client address at the last
// proxy hop. Trust exactly that hop, never the leftmost caller-supplied XFF
// or Forwarded/X-Real-IP. Keep direct service ports private in production.
export const TRUSTED_PROXY_HOPS = 1;
const WINDOW = 60_000;
const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

export const applySecurityHeaders: RequestHandler = (_req, res, next) => {
  res.set(securityHeaders({ development: process.env.NODE_ENV !== "production" }));
  res.set("Cache-Control", "private, no-store");
  next();
};

export function networkKey(req: Request): string {
  return ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? "unknown");
}

/** Only use a verified Clerk identity, never a submitted user id/header. */
export function identityKey(req: Request): string {
  const userId = getAuth(req).userId;
  return userId ? `user:${userId}` : `network:${networkKey(req)}`;
}

export function isSessionRefresh(req: Pick<Request, "method" | "path">): boolean {
  return req.method === "POST"
    && /^\/v1\/client\/sessions\/sess_[A-Za-z0-9]+\/tokens(?:\/[A-Za-z0-9_-]+)?\/?$/.test(req.path);
}

export const REQUEST_LIMITS = {
  network: { windowMs: WINDOW, limit: 600 },
  authAttempt: { windowMs: 10 * WINDOW, limit: 30 },
  authRefresh: { windowMs: 5 * WINDOW, limit: 120 },
  mutation: { windowMs: WINDOW, limit: 60 },
  // Also bound read-heavy downstream integrations independently of polling.
  provider: { windowMs: WINDOW, limit: 30 },
} as const;

/** Exported factory permits isolated tests without exhausting real users. */
export function createLimit(
  policy: { windowMs: number; limit: number },
  keyGenerator: (req: Request) => string = networkKey,
) {
  return rateLimit({
    ...policy,
    keyGenerator,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: "Too many requests. Please wait before trying again.",
      });
    },
  });
}

export function createRequestGuards() {
  const authAttempts = createLimit(REQUEST_LIMITS.authAttempt);
  const authRefresh = createLimit(REQUEST_LIMITS.authRefresh);
  const mutations = createLimit(REQUEST_LIMITS.mutation, identityKey);
  return {
    network: createLimit(REQUEST_LIMITS.network),
    clerk: ((req, res, next) => {
      if (safeMethods.has(req.method)) { next(); return; }
      (isSessionRefresh(req) ? authRefresh : authAttempts)(req, res, next);
    }) satisfies RequestHandler,
    mutations: ((req, res, next) => {
      if (safeMethods.has(req.method)) { next(); return; }
      mutations(req, res, next);
    }) satisfies RequestHandler,
    provider: createLimit(REQUEST_LIMITS.provider, identityKey),
  };
}
