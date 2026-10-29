import assert from "node:assert/strict";
import test from "node:test";

import { validateOutputSegment, writeAtomicFile, writeExclusiveBundle } from "./export-bundle.mjs";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("dangling symlinks are existing destinations and bundle collisions fail before writes", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "canvas-export-preflight-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  await symlink(join(root, "missing"), join(root, "occupied"));
  await assert.rejects(writeAtomicFile(join(root, "occupied"), "bytes"), { code: "CANVAS_EXPORT_EXISTS" });
  for (const files of [new Map([["A", "1"], ["a", "2"]]), new Map([["assets", "1"], ["assets/icon.png", "2"]])]) {
    await assert.rejects(writeExclusiveBundle(join(root, "new-parent", "bundle"), files));
  }
  assert.deepEqual(await readdir(root), ["occupied"]);
});
