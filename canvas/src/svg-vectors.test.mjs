import assert from "node:assert/strict";
import test from "node:test";
import { applySvgConversionRequests, convertSvgAssetToCanvasNode } from "./svg-vectors.mjs";

const encoder = new TextEncoder();

function svgAsset(source, path = "images/logo.svg") {
  return {
    path,
    mimeType: "image/svg+xml",
    sha256: "a".repeat(64),
    bytes: encoder.encode(source),
  };
}

const SIMPLE_SVG = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 20">
    <rect x="1" y="2" width="3" height="4" fill="#ff0000"/>
    <circle cx="7" cy="8" r="2" fill="#00ff00"/>
  </svg>
`;

test("applies copy and replace conversions deterministically", () => {
  const asset = svgAsset(SIMPLE_SVG);
  const assets = new Map([[asset.path, asset]]);
  const document = {
    version: "2.17",
    children: [{
      id: "logo",
      type: "rectangle",
      x: 4,
      y: 6,
      width: 20,
      height: 40,
      fill: { type: "image", url: asset.path, mode: "stretch" },
    }],
  };
  const [copy] = applySvgConversionRequests(document, [{
    sourceNodeId: "logo", createdId: "logo-editable", mode: "copy", offset: 24,
  }], assets);
  assert.deepEqual(copy, {
    sourceNodeId: "logo",
    createdNodeId: "logo-editable",
    shapeCount: 2,
    mode: "copy",
    fidelity: "exact",
    warnings: [],
  });
  assert.equal(document.children[0].id, "logo");
  assert.deepEqual(
    { id: document.children[1].id, x: document.children[1].x, y: document.children[1].y },
    { id: "logo-editable", x: 28, y: 30 },
  );

  applySvgConversionRequests(document, [{
    sourceNodeId: "logo", createdId: "logo-native", mode: "replace",
  }], assets);
  assert.deepEqual(document.children.map((node) => node.id), ["logo-native", "logo-editable"]);
});

test("fails closed when editable conversion would lose SVG features", () => {
  const asset = svgAsset(
    '<svg xmlns="http://www.w3.org/2000/svg"><path opacity=".5" d="M0 0h10v10z"/></svg>',
  );
  assert.throws(() => convertSvgAssetToCanvasNode({
    sourceNode: { id: "logo", type: "rectangle", width: 10, height: 10, fill: { type: "image", url: asset.path, mode: "fit" } },
    asset,
    createdId: "logo-editable",
  }), (error) => error.code === "CANVAS_SVG_CONVERSION_INCOMPLETE" && error.unsupported.includes("opacity is not editable without loss"));
});
