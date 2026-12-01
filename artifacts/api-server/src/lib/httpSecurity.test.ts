import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { createServer } from "node:http";
import express from "express";
import {
  applySecurityHeaders, createLimit, createRequestGuards,
  isSessionRefresh, networkKey, TRUSTED_PROXY_HOPS,
} from "../middlewares/httpSecurity.ts";
import { securityHeaders } from "../../../../scripts/http-security.mjs";

test("published CSP has no inline/eval script bypass and Preview framing is explicit", () => {
  const prod = securityHeaders();
  const script = prod["content-security-policy"].split("; ").find((s) => s.startsWith("script-src"))!;
  assert.ok(!script.includes("unsafe-inline") && !script.includes("unsafe-eval"));
  assert.ok(prod["content-security-policy"].includes("object-src 'none'"));
  assert.ok(prod["content-security-policy"].includes("worker-src 'self' blob:"));
  assert.ok(prod["content-security-policy"].includes("frame-ancestors 'self';"));
  assert.ok(!prod["content-security-policy"].includes("https:;"));
  assert.equal(prod["x-content-type-options"], "nosniff");
  assert.equal(prod["strict-transport-security"], "max-age=31536000");
  const dev = securityHeaders({ development: true });
  assert.ok(dev["content-security-policy"].includes("https://replit.com https://*.replit.com https://*.replit.dev"));
  assert.equal(dev["x-frame-options"], undefined);
  assert.equal(dev["strict-transport-security"], undefined);
});

test("refresh exception is narrowly restricted to actual session-token POST routes", () => {
  for (const path of ["/v1/client/sessions/sess_abc123/tokens", "/v1/client/sessions/sess_abc/tokens/portal"]) {
    assert.equal(isSessionRefresh({ method: "POST", path }), true);
    assert.equal(isSessionRefresh({ method: "GET", path }), false);
  }
  for (const path of ["/v1/client/sign_ins", "/v1/client/sign_ups", "/v1/client/sessions/sess_abc/tokens/../../sign_ins", "/v1/client/sessions/sess_abc/tokens/bad/path"]) {
    assert.equal(isSessionRefresh({ method: "POST", path }), false);
  }
});

test("network budgets ignore forged leftmost/Forwarded/Real-IP and group IPv6 prefixes", async (t) => {
  const app = express();
  app.set("trust proxy", TRUSTED_PROXY_HOPS);
  app.use(applySecurityHeaders);
  const limiter = createLimit({ windowMs: 60_000, limit: 2 });
  app.use(limiter);
  app.get("/", (_req, res) => { res.json({ ok: true }); });
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); limiter.resetKey("192.0.2.20"); });
  const address = server.address() as { port: number };
  const url = `http://127.0.0.1:${address.port}`;
  const read = (xff: string) => fetch(url, { headers: {
    "x-forwarded-for": xff, "x-real-ip": String(Math.random()), forwarded: `for=${Math.random()}`,
  } });
  assert.equal((await read("198.51.100.1, 192.0.2.20")).status, 200);
  assert.equal((await read("198.51.100.2, 192.0.2.20")).status, 200);
  const limited = await read("198.51.100.3, 192.0.2.20");
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.ok(limited.headers.get("ratelimit"));
  assert.equal(limited.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(await limited.json(), { error: "Too many requests. Please wait before trying again." });
  assert.equal((await read("198.51.100.1, 192.0.2.21")).status, 200);
  assert.equal(networkKey({ ip: "2001:db8:1234:ab01::1" } as express.Request),
    networkKey({ ip: "2001:db8:1234:ab7f::2" } as express.Request));
});

test("Clerk attempt limits do not consume the separate token refresh budget", async (t) => {
  const app = express();
  app.set("trust proxy", TRUSTED_PROXY_HOPS);
  const guards = createRequestGuards();
  app.use("/api/__clerk", guards.network, guards.clerk);
  app.post("/{*path}", (_req, res) => { res.sendStatus(204); });
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  for (let i = 0; i < 30; i++) {
    assert.equal((await fetch(`${url}/api/__clerk/v1/client/sign_ins`, { method: "POST" })).status, 204);
  }
  assert.equal((await fetch(`${url}/api/__clerk/v1/client/sign_ins`, { method: "POST" })).status, 429);
  assert.equal((await fetch(`${url}/api/__clerk/v1/client/sessions/sess_abc123/tokens`, { method: "POST" })).status, 204);
});
