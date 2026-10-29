import assert from "node:assert/strict";
import test from "node:test";
import { resolveCanvasDocument } from "./canvas-resolver.mjs";

test("dotted aliases retain numeric types and rich-text ranges follow interpolation", () => {
  const token = (value) => ({ tokenType: "number", cascade: [{ value }] });
  const content = "Size ${space.600}";
  const source = { axes: {}, variables: {
    "space.600": token(24), "space-large": token("${space.600}"),
  }, children: [{ id: "frame", type: "frame", gap: "${space-large}", children: [
    { id: "text", type: "text", content, marks: [{ type: "weight", value: 700, from: 5, to: content.length }], paragraphs: [{ from: 0, to: content.length }] },
  ] }] };
  const frame = resolveCanvasDocument(source).document.children[0];
  assert.equal(frame.gap, 24);
  assert.equal(frame.children[0].content, "Size 24");
  assert.deepEqual(frame.children[0].marks, [{ type: "weight", value: 700, from: 5, to: 7 }]);
  assert.deepEqual(frame.children[0].paragraphs, [{ from: 0, to: 7 }]);
  source.variables["space.600"] = token("${space-large}");
  assert.throws(() => resolveCanvasDocument(source), /Variable cycle/);
});

test("export resolution carries ancestor modes through nested refs and honors a ref override", () => {
  const source = {
    axes: { appearance: { modes: [{ name: "light" }, { name: "dark" }] } },
    variables: {
      bg: { tokenType: "color", cascade: [{ value: "#fff" }, { value: "#111", when: { appearance: "dark" } }] },
      ink: { tokenType: "color", cascade: [{ value: "#222" }, { value: "#eee", when: { appearance: "dark" } }] },
    },
    paragraphStyles: { label: { fill: "${ink}" } }, children: [
      { id: "inner", type: "frame", fill: "${bg}", children: [{ id: "caption", type: "text", style: "label", content: "Hi" }] },
      { id: "outer", type: "frame", children: [{ id: "nested", type: "ref", ref: "inner" }] },
      { id: "screen", type: "frame", modes: { appearance: "dark" }, children: [
        { id: "dark", type: "ref", ref: "outer" },
        { id: "light", type: "ref", ref: "outer", modes: { appearance: "light" } },
      ] },
    ],
  };
  const resolved = resolveCanvasDocument(source).document;
  const screen = resolved.children[2];
  assert.equal(screen.children[0].children[0].fill, "#111");
  assert.equal(screen.children[1].children[0].fill, "#fff");
  assert.equal(resolved.paragraphStyles[screen.children[0].children[0].children[0].style].fill, "#eee");
  assert.equal(resolved.paragraphStyles[screen.children[1].children[0].children[0].style].fill, "#222");
});

test("qualified refs use the library namespace and namespace its owned image assets", () => {
  const library = { axes: {}, variables: { ink: { tokenType: "color", cascade: [{ value: "#abcdef" }] } }, children: [
    { id: "card", type: "frame", fill: "${ink}", children: [
      { id: "photo", type: "rectangle", fill: { type: "image", url: "assets/photo.png" } },
    ] },
  ] };
  const source = { version: "2.17", module: "web", axes: {}, variables: { ink: { tokenType: "color", cascade: [{ value: "#000000" }] } }, paragraphStyles: {}, imports: { ui: { documentId: "library", pin: "live" } }, flows: [], children: [
    { id: "route", type: "frame", role: "route", children: [{ id: "instance", type: "ref", ref: "ui:card" }] },
  ] };
  const resolved = resolveCanvasDocument(source, { imports: { ui: { document: library, imports: {} } } });
  const instance = resolved.document.children[0].children[0];
  assert.equal(instance.fill, "#abcdef");
  assert.equal(instance.children[0].fill.url, "imports/ui/assets/photo.png");
});

test("imported paragraph styles keep source identity while following consumer modes", () => {
  const axes = { appearance: { modes: [{ name: "light" }, { name: "dark" }] } };
  const library = { axes, variables: { ink: { tokenType: "color", cascade: [{ value: "#111" }, { value: "#fff", when: { appearance: "dark" } }] } },
    paragraphStyles: { body: { fill: "${ink}", fontSize: 18 } }, children: [
      { id: "card", type: "frame", children: [{ id: "label", type: "text", content: "Library", paragraphs: [{ from: 0, to: 7, style: "body" }] }] },
    ] };
  const document = { axes, variables: {}, paragraphStyles: { body: { fill: "#f00", fontSize: 30 } }, children: [
    { id: "consumer", type: "text", content: "Local", paragraphs: [{ from: 0, to: 5, style: "body" }] },
    { id: "dark", type: "ref", ref: "ui:card" },
    { id: "light", type: "frame", modes: { appearance: "light" }, children: [{ id: "light-card", type: "ref", ref: "ui:card" }] },
  ] };
  const result = resolveCanvasDocument(document, { modes: { appearance: "dark" }, imports: { ui: { document: library } } }).document;
  const darkStyle = result.children[1].children[0].paragraphs[0].style;
  const lightStyle = result.children[2].children[0].children[0].paragraphs[0].style;
  assert.deepEqual(result.paragraphStyles[darkStyle], { fill: "#fff", fontSize: 18 });
  assert.deepEqual(result.paragraphStyles[lightStyle], { fill: "#111", fontSize: 18 });
  assert.deepEqual(result.paragraphStyles.body, { fill: "#f00", fontSize: 30 });
  assert.equal(document.children[0].paragraphs[0].style, "body");
  assert.equal(library.children[0].children[0].paragraphs[0].style, "body");
});
