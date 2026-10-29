import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { extractDocumentNode, extractDocumentNodes } from "./export-service.mjs";

const document = {
  version: "2.17",
  module: "generic",
  axes: {}, variables: {}, paragraphStyles: {}, imports: {}, flows: [],
  children: [{
    id: "art", type: "frame", name: "Artwork", width: 320, height: 180,
    fill: "#ffffff", children: [{ id: "box", type: "rectangle", x: 20, y: 20, width: 80, height: 60, fill: "#123456" }],
  }],
};

test("directory extraction names artifacts by node ID and rejects collisions before writing", async () => {
  const directory = await mkdtemp(join(tmpdir(), "canvas-directory-extract-"));
  try {
    const destination = `${join(directory, "images")}/`;
    const result = await extractDocumentNodes(document, { node: ["box", "art"], format: "svg", destination });
    assert.deepEqual(result.artifacts, [join(destination, "box.svg"), join(destination, "art.svg")]);
    assert.deepEqual((await readdir(destination)).sort(), ["art.svg", "box.svg"]);
    assert.match(await readFile(result.artifacts[0], "utf8"), /<svg/u);
    await assert.rejects(extractDocumentNodes(document, { node: ["art"], format: "svg", destination }), { code: "CANVAS_EXPORT_EXISTS" });
    for (const node of [["art", "art"], ["art", "ART"], ["art", "../escape"], ["art", "missing"]]) {
      const invalid = `${join(directory, "invalid")}/`;
      await assert.rejects(extractDocumentNodes(document, { node, format: "svg", destination: invalid }));
      await assert.rejects(readdir(invalid), { code: "ENOENT" });
    }
    const single = await extractDocumentNode(document, { nodeId: "box", format: "svg", destination: `${join(directory, "single")}/` });
    assert.deepEqual(single.artifacts, [join(directory, "single", "box.svg")]);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
