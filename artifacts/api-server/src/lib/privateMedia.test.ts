import test from "node:test";
import assert from "node:assert/strict";
import { createServer, get, type Server } from "node:http";
import { once } from "node:events";
import { Writable, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import { Storage } from "@google-cloud/storage";
import { servePrivateMedia } from "./privateMedia.ts";

async function listen(server: Server): Promise<string> {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return `http://127.0.0.1:${address.port}`;
}

async function until(check: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (check()) return;
    await delay(10);
  }
  assert.fail("stream lifecycle did not settle within two seconds");
}

test("private media uses one transport pipeline and releases downloads on every exit", { timeout: 30_000 }, async (t) => {
  // Exercise the installed SDK and its real HTTP transport, not mocked
  // PassThrough streams: the old warning requires large bodies/backpressure.
  const body = Buffer.alloc(2 * 1024 * 1024, 0x61);
  body.write("ftyp", 4);
  let mode: "normal" | "slow" | "pending" | "error" | "truncated" = "normal";
  let active = 0;
  let mediaRequests = 0;
  let bytesSent = 0;
  const warnings: string[] = [];
  const onWarning = (warning: Error) => {
    if (warning.name === "MaxListenersExceededWarning") warnings.push(warning.message);
  };
  process.on("warning", onWarning);
  const storageServer = createServer((req, res) => {
    if (!req.url?.includes("alt=media")) {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ size: String(body.length), contentType: "video/mp4" }));
      return;
    }
    mediaRequests++;
    active++;
    let timer: ReturnType<typeof setTimeout> | undefined;
    res.once("close", () => { active--; clearTimeout(timer); });
    if (mode === "pending") return; // No headers: abort must cancel fetch too.
    if (mode === "error") { res.writeHead(503); res.end("storage unavailable"); return; }
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Number(range[2]) : body.length - 1;
    res.writeHead(range ? 206 : 200, {
      "Content-Type": "video/mp4",
      "Content-Length": end - start + 1,
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${body.length}` } : {}),
    });
    if (mode === "normal") { res.end(body.subarray(start, end + 1)); return; }
    let cursor = start;
    const send = () => {
      if (res.destroyed) return;
      const chunk = body.subarray(cursor, Math.min(cursor + 16384, end + 1));
      cursor += chunk.length;
      bytesSent += chunk.length;
      res.write(chunk);
      if (mode === "truncated") { timer = setTimeout(() => res.destroy(), 10); return; }
      if (cursor > end) { res.end(); return; }
      timer = setTimeout(send, 5);
    };
    send();
  });
  const storageUrl = await listen(storageServer);
  const storage = new Storage({
    projectId: "stream-regression",
    apiEndpoint: storageUrl,
    useAuthWithCustomEndpoint: false,
    retryOptions: { autoRetry: false },
  });
  const file = storage.bucket("private-test").file("orientation.mp4");
  const streams: Readable[] = [];
  const errors: unknown[] = [];
  let settled = 0;
  const app = express();
  // A fixture bearer credential isolates stream regression from live identity
  // services. Production Clerk and per-asset assignment guards stay in portal.ts.
  app.get("/private-video", async (req, res) => {
    if (req.get("authorization") !== "Bearer media-test") { res.sendStatus(401); return; }
    try {
      await servePrivateMedia(req, res, {
        getMetadata: file.getMetadata.bind(file),
        createReadStream(options) {
          const stream = file.createReadStream(options);
          streams.push(stream);
          return stream;
        },
      }, { fileName: "orientation.mp4", mediaType: "video/mp4" });
    } catch (error) {
      errors.push(error);
      res.destroy();
    } finally { settled++; }
  });
  const portalServer = createServer(app);
  const portalUrl = await listen(portalServer);
  t.after(async () => {
    portalServer.closeAllConnections();
    storageServer.closeAllConnections();
    await Promise.all([new Promise<void>((resolve) => portalServer.close(() => resolve())),
      new Promise<void>((resolve) => storageServer.close(() => resolve()))]);
    process.off("warning", onWarning);
  });

  async function read(range?: string, authenticated = true) {
    return new Promise<{ status: number; headers: import("node:http").IncomingHttpHeaders; data: Buffer }>((resolve, reject) => {
      get(`${portalUrl}/private-video`, {
        headers: { ...(authenticated ? { authorization: "Bearer media-test" } : {}), ...(range ? { range } : {}) },
      }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
          res.pause();
          setTimeout(() => res.resume(), 1);
        });
        res.on("error", reject);
        res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, data: Buffer.concat(chunks) }));
      }).on("error", reject);
    });
  }

  await t.test("unauthenticated requests never open private storage", async () => {
    assert.equal((await read("bytes=0-100", false)).status, 401);
    assert.equal(mediaRequests, 0);
  });
  await t.test("large slow SDK reads do not exceed default listener limits", async () => {
    for (let i = 0; i < 3; i++) {
      const source = file.createReadStream({ start: 0, end: body.length - 1 });
      let received = 0;
      await pipeline(source, new Writable({
        write(chunk, _encoding, callback) { received += chunk.length; setTimeout(callback, 1); },
      }));
      assert.equal(received, body.length);
      assert.ok(source.destroyed);
    }
    await delay(0);
    assert.deepEqual(warnings, []);
  });
  await t.test("repeated and concurrent authenticated ranges return exact 206 bytes", async () => {
    for (let i = 0; i < 12; i++) {
      const start = i * 100;
      const result = await read(`bytes=${start}-${body.length - 1}`);
      assert.equal(result.status, 206);
      assert.equal(result.headers["content-range"], `bytes ${start}-${body.length - 1}/${body.length}`);
      assert.equal(Number(result.headers["content-length"]), body.length - start);
      assert.equal(result.headers["cache-control"], "private, no-store");
      assert.equal(result.headers["content-type"], "video/mp4");
      assert.deepEqual(result.data, body.subarray(start));
    }
    await Promise.all(Array.from({ length: 4 }, async () => {
      const result = await read("bytes=100-");
      assert.equal(result.status, 206);
      assert.deepEqual(result.data, body.subarray(100));
    }));
    await until(() => active === 0 && streams.every((stream) => stream.destroyed));
    assert.deepEqual(warnings, []);
    assert.deepEqual(errors, []);
  });
  await t.test("full reads, clamped ranges and invalid ranges retain their behavior", async () => {
    const full = await read();
    assert.equal(full.status, 200);
    assert.deepEqual(full.data, body);
    const clamped = await read(`bytes=${body.length - 10}-${body.length + 100}`);
    assert.equal(clamped.status, 206);
    assert.deepEqual(clamped.data, body.subarray(-10));
    const before = mediaRequests;
    for (const range of ["bytes=9-2", `bytes=${body.length}-`, "bytes=0-1,5-6", "invalid"]) {
      const invalid = await read(range);
      assert.equal(invalid.status, 416);
      assert.equal(invalid.headers["content-range"], `bytes */${body.length}`);
    }
    assert.equal(mediaRequests, before);
  });

  for (const abortMode of ["slow", "pending"] as const) {
    await t.test(`client abort cancels storage ${abortMode === "pending" ? "before headers" : "mid-download"}`, async () => {
      await until(() => active === 0);
      mode = abortMode;
      bytesSent = 0;
      const before = mediaRequests;
      const beforeSettled = settled;
      const request = get(`${portalUrl}/private-video`, { headers: {
        authorization: "Bearer media-test", range: `bytes=0-${body.length - 1}`,
      } }, (res) => res.once("data", () => request.destroy()));
      request.on("error", () => {});
      await until(() => mediaRequests > before);
      if (abortMode === "pending") request.destroy();
      await until(() => active === 0 && settled > beforeSettled && streams.at(-1)!.destroyed);
      assert.ok(bytesSent < body.length);
      assert.deepEqual(errors, []);
    });
  }
  await t.test("aborting one download does not destroy other downloads sharing the agent", async () => {
    mode = "slow";
    const survivor = read("bytes=0-");
    const cancelled = get(`${portalUrl}/private-video`, { headers: {
      authorization: "Bearer media-test", range: "bytes=0-",
    } }, (res) => res.resume());
    cancelled.on("error", () => {});
    await until(() => active === 2);
    cancelled.destroy();
    const result = await survivor;
    assert.equal(result.status, 206);
    assert.deepEqual(result.data, body);
    await until(() => active === 0 && streams.every((stream) => stream.destroyed));
    assert.deepEqual(errors, []);
    assert.deepEqual(warnings, []);
  });
  for (const errorMode of ["error", "truncated"] as const) {
    await t.test(`storage ${errorMode} closes both streams and reports the failure`, async () => {
      mode = errorMode;
      const before = errors.length;
      await assert.rejects(read("bytes=0-"));
      await until(() => active === 0 && streams.at(-1)!.destroyed && errors.length > before);
      await delay(0);
      assert.deepEqual(warnings, []);
    });
  }
});
