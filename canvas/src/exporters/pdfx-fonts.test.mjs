import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { exportPdf } from "./pdf.mjs";

const font = await readFile(new URL("../../vendor/open-pencil/fonts/Inter-Regular.ttf", import.meta.url));
async function fixture(text = "Canvas office affine 123") {
  const ir = { outputs: [{ id: "page", width: 400, height: 100, physical: { w: 400, h: 100, unit: "px" }, nodes: [{ id: "text", z: 0, type: "text", capability: { verdict: "native" }, geometry: { x: 10, y: 10, w: 380, h: 60 }, paint: {}, semantics: { content: text, runs: [{ from: 0, to: text.length, fontFamily: "Inter", fontSize: 24 }] } }] }] };
  return PDFDocument.load(await exportPdf(ir, { fonts: { "Inter:400": font } }), { updateMetadata: false });
}

test("PDF export rejects missing glyphs instead of drawing a silent notdef box", async () => {
  await assert.rejects(fixture("\u{10ffff}"), { code: "CANVAS_PDF_GLYPH_MISSING" });
});
