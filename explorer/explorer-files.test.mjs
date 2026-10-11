import assert from "node:assert/strict";
import test from "node:test";

import {
  chooseExplorerRoot,
  createDirectory,
  forgetExplorerRoot,
  listDirectory,
  readEntry,
  resolveEntryPath,
  restoreExplorerRoot,
  watchEntry,
  writeTextEntry,
} from "./explorer-files.mjs";

test("chooses and restores roots by path, and forgets the matching picker grant", async () => {
  const calls = [];
  const file = { id: "root", path: "/workspace", kind: "directory", name: "Workspace" };
  const files = {
    async pick(kind) {
      calls.push(["pick", kind]);
      return file;
    },
    async list() {
      return [file];
    },
    async revoke(id) {
      calls.push(["revoke", id]);
    },
  };
  const root = await chooseExplorerRoot(files);
  assert.deepEqual(root, { path: "/workspace", name: "Workspace" });
  assert.deepEqual(await restoreExplorerRoot(files), root);
  await forgetExplorerRoot(root, files);
  assert.deepEqual(calls, [
    ["pick", "directory"],
    ["revoke", "root"],
  ]);
  assert.equal(
    await chooseExplorerRoot({
      async pick() {
        return null;
      },
    }),
    null,
  );
  assert.equal(
    await restoreExplorerRoot({
      async list() {
        return [];
      },
    }),
    null,
  );
});

test("routes path-backed work through private controller handlers", async () => {
  const calls = [];
  globalThis.penkra = {
    controller: {
      async invoke(handler, input) {
        calls.push([handler, input]);
        if (handler === "explorer.listDirectory") return [];
        if (handler === "explorer.resolvePath") return "/workspace/app.js";
        if (handler === "explorer.readBinary") {
          return { base64: "aGVsbG8=", totalBytes: 5, complete: true };
        }
        return null;
      },
    },
  };
  const root = { path: "/workspace" };
  await listDirectory(root, "src");
  assert.equal(await resolveEntryPath(root, "app.js"), "/workspace/app.js");
  assert.equal(await (await readEntry(root, "README.md")).text(), "hello");
  assert.deepEqual(
    calls.map(([handler]) => handler),
    ["explorer.listDirectory", "explorer.resolvePath", "explorer.readBinary"],
  );
  delete globalThis.penkra;
});

test("directory and editing operations use only path-rooted controller calls", async () => {
  const calls = [];
  globalThis.penkra = {
    controller: {
      async invoke(handler, input) {
        calls.push([handler, input]);
        return [];
      },
    },
  };
  const root = { path: "/workspace" };
  await listDirectory(root);
  await writeTextEntry(root, "file", "next");
  await createDirectory(root, "docs", "notes");
  assert.deepEqual(calls, [
    ["explorer.listDirectory", { rootPath: "/workspace", relativePath: "" }],
    ["explorer.writeText", { rootPath: "/workspace", relativePath: "file", source: "next" }],
    ["explorer.createDirectory", { rootPath: "/workspace", relativePath: "docs/notes" }],
  ]);
  delete globalThis.penkra;
});

test("watch refresh finishes before the next watch is armed", async () => {
  let resolveWatch;
  let resolveRefresh;
  let refreshed;
  let rearmed;
  const calls = [];
  const watching = new Promise((resolve) => {
    resolveWatch = resolve;
  });
  const refresh = new Promise((resolve) => {
    resolveRefresh = resolve;
  });
  const beganRefresh = new Promise((resolve) => {
    refreshed = resolve;
  });
  const secondWatch = new Promise((resolve) => {
    rearmed = resolve;
  });
  let stopSecondWatch;
  globalThis.penkra = {
    controller: {
      async invoke(handler) {
        calls.push(handler);
        if (calls.length === 1) return watching;
        rearmed();
        await new Promise((resolve) => {
          stopSecondWatch = resolve;
        });
      },
    },
  };
  const unsubscribe = await watchEntry({ path: "/workspace" }, "", async () => {
    calls.push("refresh");
    refreshed();
    await refresh;
  });
  resolveWatch();
  await beganRefresh;
  assert.deepEqual(calls, ["explorer.watch", "refresh"]);
  resolveRefresh();
  await secondWatch;
  assert.deepEqual(calls, ["explorer.watch", "refresh", "explorer.watch"]);
  unsubscribe();
  stopSecondWatch();
  delete globalThis.penkra;
});
