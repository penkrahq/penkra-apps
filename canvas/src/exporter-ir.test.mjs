import assert from "node:assert/strict";
import test from "node:test";
import { buildExporterIR, buildExtractionIR } from "./exporter-ir.mjs";
import { exportSvg } from "./exporters/svg.mjs";

test("SVG extraction keeps ancestor modes across nested component refs", () => {
  const source = {
    version: "2.17", axes: { appearance: { modes: [{ name: "light" }, { name: "dark" }] } },
    variables: { bg: { tokenType: "color", cascade: [{ value: "#ffffff" }, { value: "#111214", when: { appearance: "dark" } }] } },
    children: [
      { id: "tile", type: "frame", width: 20, height: 20, fill: "${bg}" },
      { id: "row", type: "frame", width: 20, height: 20, children: [{ id: "nested", type: "ref", ref: "tile" }] },
      { id: "screen", type: "frame", width: 60, height: 20, layout: "none", modes: { appearance: "dark" }, children: [
        { id: "dark", type: "ref", ref: "row" },
        { id: "light", type: "ref", ref: "row", x: 30, modes: { appearance: "light" } },
      ] },
    ],
  };
  const ir = buildExtractionIR(source, { nodeId: "screen", format: "svg" });
  const svg = exportSvg(ir, ir.outputs[0]);
  assert.match(svg, /id="dark\/nested"[^>]*fill="#111214"/u);
  assert.match(svg, /id="light\/nested"[^>]*fill="#ffffff"/u);
});

test("unsupported root paint rasterizes the complete output subtree", () => {
  const source = { version: "2.17", module: "deck", axes: {}, variables: {}, paragraphStyles: {}, imports: {}, flows: [], children: [
    { id: "slide", type: "frame", role: "slide", width: 400, height: 300, physical: { w: 4, h: 3, unit: "in" }, effect: { type: "blur", radius: 8 }, children: [
      { id: "child", type: "rectangle", x: 10, y: 10, width: 100, height: 50, fill: "#123456" },
    ] },
  ] };
  const ir = buildExporterIR(source, { role: "slide", frames: ["slide"] });
  assert.deepEqual(ir.rasters.map((raster) => raster.id), ["slide"]);
  assert.deepEqual(ir.outputs[0].nodes.map((node) => node.id), ["slide"]);
  assert.equal(ir.outputs[0].nodes[0].parent, ir.outputs[0].root.id);
  assert.notEqual(ir.outputs[0].root.id, "slide");
  assert.ok(ir.consequences.some((entry) => entry.node === "slide" && entry.kind === "raster"));
});

test("SVG retains depth-first paint order across nested sibling indices", () => {
  const source = { version: "2.17", module: "generic", axes: {}, variables: {}, paragraphStyles: {}, imports: {}, flows: [], children: [
    { id: "art", type: "frame", width: 100, height: 100, children: [
      { id: "back", type: "rectangle", width: 100, height: 100, fill: "#000000" },
      { id: "front", type: "frame", width: 100, height: 100, fill: "#ffffff", children: [
        { id: "detail", type: "rectangle", width: 10, height: 10, fill: "#123456" },
      ] },
    ] },
  ] };
  const ir = buildExtractionIR(source, { nodeId: "art" });
  const svg = exportSvg(ir, ir.outputs[0]);
  assert.ok(svg.indexOf('id="back"') < svg.indexOf('id="front"'));
  assert.ok(svg.indexOf('id="front"') < svg.indexOf('id="detail"'));
});

test("node and paint blends retain the root backdrop in raster output", () => {
  for (const paintBlend of [false, true]) {
    const source = { module: "deck", children: [{ id: "slide", type: "frame", role: "slide", width: 300, height: 200,
      physical: { w: 3, h: 2, unit: "in" }, fill: "#FFFFFF", children: [
        { id: "backdrop", type: "rectangle", width: 200, height: 150, fill: "#F4A261" },
        { id: "blend", type: "rectangle", x: 50, y: 40, width: 150, height: 100,
          ...(paintBlend ? { fill: { type: "color", color: "#336699", blendMode: "multiply" } } : { fill: "#336699", blendMode: "multiply" }) },
      ],
    }] };
    const ir = buildExporterIR(source, { role: "slide", frames: ["slide"] });
    assert.deepEqual(ir.rasters.map(raster => raster.id), ["slide"]);
    assert.equal(ir.outputs[0].nodes.length, 1);
    assert.equal(ir.outputs[0].nodes[0].capability.verdict, "raster");
    assert.equal(ir.outputs[0].nodes[0].id, "slide");
  }
});
