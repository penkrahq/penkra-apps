import assert from "node:assert/strict";
import test from "node:test";
import { validateCanvasDocument } from "./canvas-schema.mjs";

function document() { return { version: "2.15", module: "deck", axes: {}, variables: {}, paragraphStyles: {}, imports: {}, flows: [], children: [{ id: "slide", type: "frame", role: "slide", children: [{ id: "copy", type: "text", content: "Hi", paragraphs: [{ from: 0, to: 2 }], marks: [] }] }] }; }

test("validation rejects mutual component recursion before resolver expansion", () => {
  const value = document();
  value.children.unshift(
    { id: "a", type: "frame", children: [{ id: "a-to-b", type: "ref", ref: "b" }] },
    { id: "b", type: "frame", children: [{ id: "b-to-a", type: "ref", ref: "a" }] },
  );
  value.children[2].children.push({ id: "use-a", type: "ref", ref: "a" });
  assert.throws(() => validateCanvasDocument(value), /Component ref cycle/);
});
