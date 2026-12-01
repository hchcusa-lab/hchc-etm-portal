import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { createPortalServer } from "../artifacts/portal-hchcusa/server.mjs";

test("published page server protects HTML/assets, deep links, ranges and source boundaries", async (t) => {
  const temp = await mkdtemp(path.join(tmpdir(), "hchc-public-"));
  const root = path.join(temp, "public");
  await mkdir(path.join(root, "assets"), { recursive: true });
  await writeFile(path.join(root, "index.html"), "<!doctype html><title>HCHC</title>");
  await writeFile(path.join(root, "assets", "app-abcdefgh.js"), "export default 123;");
  await writeFile(path.join(temp, "outside.txt"), "PRIVATE");
  await symlink(path.join(temp, "outside.txt"), path.join(root, "outside.txt"));
  const server = createPortalServer(root).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(temp, { recursive: true, force: true });
  });
  for (const route of ["/", "/sign-in", "/workspace/compliance", "/admin/members"]) {
    const response = await fetch(base + route);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("cache-control"), "no-store");
    const scriptPolicy = response.headers.get("content-security-policy").split("; ").find((s) => s.startsWith("script-src"));
    assert.ok(!scriptPolicy.includes("'unsafe-inline'") && !scriptPolicy.includes("'unsafe-eval'"));
    assert.ok((await response.text()).includes("<title>HCHC</title>"));
  }
  const js = await fetch(`${base}/assets/app-abcdefgh.js`);
  assert.equal(js.headers.get("content-type"), "text/javascript; charset=utf-8");
  assert.equal(js.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal((await fetch(`${base}/assets/missing.js`)).status, 404);
  for (const route of ["/.env", "/%2e%2e%2foutside.txt", "/outside.txt", "/%5coutside.txt"]) {
    assert.equal((await fetch(base + route)).status, 404);
  }
  assert.equal((await fetch(base, { method: "POST" })).status, 405);
  const head = await fetch(base + "/sign-in", { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  const range = await fetch(`${base}/assets/app-abcdefgh.js`, { headers: { Range: "bytes=0-5" } });
  assert.equal(range.status, 206);
  assert.equal(await range.text(), "export");
  assert.equal((await fetch(`${base}/assets/app-abcdefgh.js`, { headers: { Range: "bytes=999-" } })).status, 416);
});
