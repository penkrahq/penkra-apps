import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("owned engine matches provenance and avoids dynamic code", async () => {
  const engine = await readFile(new URL("vendor/open-pencil/engine.source.mjs", root), "utf8");
  const provenance = JSON.parse(await readFile(
    new URL("vendor/open-pencil/PROVENANCE.json", root),
    "utf8",
  ));

  assert.equal(createHash("sha256").update(engine).digest("hex"), provenance.sourceEngineSha256);
  assert.doesNotMatch(engine, /\bnew Function\s*\(|\bFunction\s*\(\s*["'`]return this/u);
});
