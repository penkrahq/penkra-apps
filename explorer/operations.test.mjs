import assert from "node:assert/strict";
import * as FS from "node:fs/promises";
import { tmpdir } from "node:os";
import * as Path from "node:path";
import test from "node:test";

const controllerHandlers = new Map();
globalThis.penkra = {
  operations: {
    handle(key, handler) {
      void key; void handler;
    },
  },
  controller: {
    subscription(key, handler) {
      void key; void handler;
    },
    handle(key, handler) {
      controllerHandlers.set(key, handler);
    },
  },
};

await import("./operations.js");

async function withRoot(t) {
  const root = await FS.realpath(await FS.mkdtemp(Path.join(tmpdir(), "penkra-explorer-")));
  t.after(() => FS.rm(root, { recursive: true, force: true }));
  return root;
}

test("rejects parent escapes and symlink escapes for reads and writes", async (t) => {
  const rootPath = await withRoot(t);
  const outside = await withRoot(t);
  await FS.writeFile(Path.join(outside, "outside.txt"), "unchanged");
  await FS.symlink(outside, Path.join(rootPath, "link"));
  await FS.symlink(Path.join(outside, "missing.txt"), Path.join(rootPath, "dangling"));
  for (const relativePath of ["../outside", "link/outside.txt"]) {
    await assert.rejects(controllerHandlers.get("explorer.stat")({ rootPath, relativePath }));
    await assert.rejects(
      controllerHandlers.get("explorer.writeText")({ rootPath, relativePath, source: "changed" }),
    );
  }
  await assert.rejects(
    controllerHandlers.get("explorer.createDirectory")({ rootPath, relativePath: "link/new" }),
  );
  await assert.rejects(
    controllerHandlers.get("explorer.writeText")({
      rootPath,
      relativePath: "dangling",
      source: "changed",
    }),
  );
  assert.equal(await FS.readFile(Path.join(outside, "outside.txt"), "utf8"), "unchanged");
  await assert.rejects(FS.stat(Path.join(outside, "missing.txt")));
  await controllerHandlers.get("explorer.writeText")({
    rootPath,
    relativePath: "new.txt",
    source: "inside",
  });
  assert.equal(await FS.readFile(Path.join(rootPath, "new.txt"), "utf8"), "inside");
});

test("in-root symlinks use target metadata; dangling and escaping links are unavailable", async (t) => {
  const rootPath = await withRoot(t);
  const outside = await withRoot(t);
  await FS.mkdir(Path.join(rootPath, "directory"));
  await FS.writeFile(Path.join(rootPath, "file"), "contents");
  await FS.symlink("directory", Path.join(rootPath, "directory-link"));
  await FS.symlink("file", Path.join(rootPath, "file-link"));
  await FS.symlink("absent", Path.join(rootPath, "dangling"));
  await FS.symlink(outside, Path.join(rootPath, "escaping"));
  const entries = await controllerHandlers.get("explorer.listDirectory")({
    rootPath,
    relativePath: "",
  });
  const directory = entries.find((entry) => entry.name === "directory-link");
  assert.equal(directory.kind, "directory");
  assert.equal(directory.relativePath, "directory-link");
  assert.equal(directory.size, (await FS.stat(Path.join(rootPath, "directory"))).size);
  const file = entries.find((entry) => entry.name === "file-link");
  assert.equal(file.kind, "file");
  assert.equal(file.size, 8);
  assert.equal(file.modifiedAt, (await FS.stat(Path.join(rootPath, "file"))).mtime.toISOString());
  for (const name of ["dangling", "escaping"]) {
    const entry = entries.find((entry) => entry.name === name);
    assert.equal(entry.kind, "unavailable");
    assert.equal(typeof entry.error, "string");
    assert.ok(entry.error.length > 0);
  }
});
