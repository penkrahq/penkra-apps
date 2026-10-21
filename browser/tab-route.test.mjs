import assert from "node:assert/strict";
import test from "node:test";
import { createTabRouteRecorder } from "./tab-route.mjs";

test("records committed URLs once, including history and blank navigation", () => {
  const writes = [];
  const record = createTabRouteRecorder({
    setRoute: async (value) => { writes.push(value); },
  }, assert.fail);
  record(null);
  record({ url: "https://pending.example", lastCommittedUrl: null });
  assert.equal(writes.length, 0);
  record({ lastCommittedUrl: "https://example.com/final" });
  record({ lastCommittedUrl: "https://example.com/final", title: "Changed" });
  record({ url: "https://pending.example", lastCommittedUrl: "https://example.com/final" });
  record({ lastCommittedUrl: "https://example.com/final#section" });
  record({ lastCommittedUrl: "https://example.com/final" });
  record({ lastCommittedUrl: "about:blank" });
  assert.deepEqual(writes.map((write) => write.state.url), [
    "https://example.com/final", "https://example.com/final#section",
    "https://example.com/final", "about:blank",
  ]);
  assert.ok(writes.every((write) => write.route === "/"));
});

test("surfaces a rejected persistence write without retrying it", async () => {
  const failure = new Error("write rejected");
  const errors = [];
  const record = createTabRouteRecorder({ setRoute: async () => { throw failure; } },
    (error) => errors.push(error));
  record({ lastCommittedUrl: "https://example.com" });
  await Promise.resolve();
  assert.deepEqual(errors, [failure]);
});
