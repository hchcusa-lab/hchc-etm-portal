import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pipeline } from "node:stream/promises";
import { securityHeaders } from "../../scripts/http-security.mjs";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
};

/** Serve only the compiled public tree, never workspace/source/secret files. */
export function createPortalServer(root = fileURLToPath(new URL("./dist/public", import.meta.url))) {
  const rootPromise = realpath(root);
  const server = createServer(async (req, res) => {
    Object.entries(securityHeaders()).forEach(([key, value]) => res.setHeader(key, value));
    res.setHeader("Cache-Control", "no-store");
    const finish = (status, message) => {
      res.statusCode = status;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end(req.method === "HEAD" ? undefined : message);
    };
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      finish(405, "Method not allowed");
      return;
    }
    let pathname;
    try { pathname = decodeURIComponent((req.url ?? "/").split("?")[0]); }
    catch { finish(400, "Invalid path"); return; }
    if (!pathname.startsWith("/") || pathname.includes("\\") || pathname.includes("\0")
        || pathname.split("/").some((part) => part === ".." || part.startsWith("."))) {
      finish(404, "Not found"); return;
    }
    try {
      const publicRoot = await rootPromise;
      let file = path.join(publicRoot, pathname);
      let info = await stat(file).catch(() => null);
      if (info?.isDirectory() || (!info && !path.extname(pathname))) {
        file = path.join(publicRoot, "index.html");
        info = await stat(file);
      }
      if (!info?.isFile() || !(path.extname(file) in types)) { finish(404, "Not found"); return; }
      file = await realpath(file);
      if (!file.startsWith(`${publicRoot}${path.sep}`)) { finish(404, "Not found"); return; }
      res.setHeader("Content-Type", types[path.extname(file)]);
      res.setHeader("Accept-Ranges", "bytes");
      // Only Vite's content-hashed assets get long-lived caching.
      if (/^\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(js|css|woff2|png|jpg|webp)$/.test(pathname)) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      }
      let start = 0;
      let end = info.size - 1;
      if (req.headers.range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        if (!match || (!match[1] && !match[2])) {
          res.setHeader("Content-Range", `bytes */${info.size}`);
          finish(416, "Invalid range"); return;
        }
        start = match[1] ? Number(match[1]) : Math.max(0, info.size - Number(match[2]));
        end = match[1] && match[2] ? Math.min(Number(match[2]), end) : end;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= info.size) {
          res.setHeader("Content-Range", `bytes */${info.size}`);
          finish(416, "Invalid range"); return;
        }
        res.statusCode = 206;
        res.setHeader("Content-Range", `bytes ${start}-${end}/${info.size}`);
      }
      res.setHeader("Content-Length", String(Math.max(0, end - start + 1)));
      if (req.method === "HEAD" || info.size === 0) { res.end(); return; }
      await pipeline(createReadStream(file, { start, end }), res);
    } catch {
      if (res.headersSent) res.destroy();
      else finish(500, "Unable to serve this request");
    }
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("A valid PORT is required");
  const server = createPortalServer();
  server.on("error", () => {
    process.stderr.write('{"level":"error","event":"portal_server_failed"}\n');
    process.exitCode = 1;
  });
  server.listen(port, "0.0.0.0", () => {
    process.stdout.write('{"level":"info","event":"portal_server_listening"}\n');
  });
  process.on("SIGTERM", () => server.close());
}
