import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("./analytics.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

function loadAnalytics(window) {
  const context = { exports: {}, ...(window === undefined ? {} : { window }) };
  vm.runInNewContext(compiled, context);
  return context.exports.trackEvent;
}

test("analytics is safe without a browser or injected tracker", () => {
  assert.doesNotThrow(() => loadAnalytics()("video_play"));
  assert.doesNotThrow(() => loadAnalytics({})("video_play"));
});

test("analytics forwards only the supplied event and dimensions", () => {
  const calls = [];
  const track = loadAnalytics({ umami: { track: (...args) => calls.push(args) } });
  const dimensions = { carousel_type: "shorts", video_position: 2 };
  track("video_play", dimensions);
  track("workspace_access_clicked");
  assert.deepEqual(calls, [
    ["video_play", dimensions],
    ["workspace_access_clicked", undefined],
  ]);
});

test("synchronous tracker errors never escape", () => {
  const track = loadAnalytics({ umami: { track() { throw new Error("blocked"); } } });
  assert.doesNotThrow(() => track("video_play"));
});

test("asynchronous tracker failures are handled", async () => {
  const track = loadAnalytics({
    umami: { track: () => Promise.reject(new Error("offline")) },
  });
  assert.doesNotThrow(() => track("video_play"));
  // An unhandled rejection would fail this test in Node's test runner.
  await new Promise((resolve) => setImmediate(resolve));
});
