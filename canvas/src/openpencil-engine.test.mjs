import assert from "node:assert/strict";
import test from "node:test";
import { createOpenPencilEditor, createOpenPencilGraph, createOpenPencilInstanceHydrator, hydrateOpenPencilGraphInstances, refreshOpenPencilEditor, refreshOpenPencilImageAssets, sceneEventToPenMutations, sceneNodePropertySnapshot, sceneNodeInsertionMutation, sceneStyleRunsToMarks, sceneTextEditCommitMutations, sceneUpdateToMutations } from "./openpencil-engine.mjs";
import { prepareOpenPencilRenderDocument } from "./openpencil-render-document.mjs";
import { createSurfaceMutationBoundary } from "./surface-mutation-boundary.mjs";

test("deferred graph creation terminates when a definition references an empty component", () => {
  const graph = createOpenPencilGraph({ children: [
    { id: "empty-component", type: "frame", width: 20, height: 20, children: [] },
    {
      id: "parent-component",
      type: "frame",
      width: 100,
      height: 100,
      children: [{ id: "empty-definition-instance", type: "ref", ref: "empty-component" }],
    },
    { id: "external-instance", type: "ref", ref: "parent-component" },
  ] }, new Map(), null, { deferExternalInstances: true });

  assert.equal(graph.getNode("empty-definition-instance").childIds.length, 0);
  assert.equal(graph.getNode("external-instance").childIds.length, 0);
});

test("hydration requests one render without scheduling a global component sync", async () => {
  const document = { children: [
    {
      id: "component",
      type: "frame",
      reusable: true,
      width: 200,
      height: 80,
      children: [{ id: "label", type: "text", content: "Original", fontSize: 16 }],
    },
    { id: "instance", type: "ref", ref: "component", x: 40, y: 40 },
  ] };
  const editor = createOpenPencilEditor(document, {
    deferExternalInstances: true,
    getViewportSize: () => ({ width: 800, height: 600 }),
  });
  const hydrator = createOpenPencilInstanceHydrator({
    editor,
    document,
    getViewportSize: () => ({ width: 800, height: 600 }),
  });
  const beforeHydration = editor.state.sceneVersion;
  let authoredEvents = 0;
  editor.onEditorEvent("node:created", () => authoredEvents++);
  editor.onEditorEvent("node:updated", () => authoredEvents++);
  assert.deepEqual(hydrator.hydrateVisible(), ["instance"]);
  await Promise.resolve();
  assert.equal(editor.state.sceneVersion, beforeHydration + 1);
  assert.equal(authoredEvents, 0);
  assert.equal(editor.graph.getNode("instance").childIds.length, 1);

  const beforeAuthorEdit = editor.state.sceneVersion;
  editor.graph.updateNode("label", { text: "Changed" });
  await Promise.resolve();
  assert.ok(editor.state.sceneVersion > beforeAuthorEdit + 1);
  assert.ok(authoredEvents > 0);
});

test("a remote component refresh cannot echo renderer lifecycle events as authored updates", () => {
  const source = { children: [
    {
      id: "component",
      type: "frame",
      width: 200,
      height: 80,
      children: [{ id: "label", type: "text", content: "Before", fontSize: 16 }],
    },
    { id: "instance", type: "ref", ref: "component", x: 40, y: 40 },
  ] };
  const refreshed = structuredClone(source);
  refreshed.children[0].children[0].content = "After";
  refreshed.children[0].children.push({
    id: "icon",
    type: "rectangle",
    width: 16,
    height: 16,
    fill: "#2563EB",
  });

  const editor = createOpenPencilEditor(source, { deferExternalInstances: true });
  hydrateOpenPencilGraphInstances(editor.graph, source, ["instance"]);
  const authored = [];
  const boundary = createSurfaceMutationBoundary((mutations) => authored.push(...mutations));
  editor.onEditorEvent("node:created", (node) => boundary.emit([{
    kind: "insert-node",
    node: { id: node.id },
  }]));
  editor.onEditorEvent("node:deleted", (nodeId) => boundary.emit([{ kind: "delete-node", nodeId }]));
  editor.onEditorEvent("node:updated", (nodeId) => boundary.emit([{
    kind: "set-property",
    nodeId,
    property: "content",
    value: "renderer-derived",
  }]));

  boundary.runRendererSync(() => refreshOpenPencilEditor(
    editor,
    refreshed,
    "instance",
    new Map(),
    null,
    { deferExternalInstances: true, hydrateInstanceIds: ["instance"] },
  ));

  assert.deepEqual(authored, []);
  assert.equal(editor.graph.getNode("label").text, "After");
  assert.ok(editor.graph.getNode("icon"));
});

test("late image assets update the current graph and future component clones without authored edits", () => {
  const source = { version: "2.17", children: [
    { id: "source", type: "frame", width: 100, height: 40, children: [
      { id: "art", type: "rectangle", width: 20, height: 20,
        fill: { type: "image", url: "images/art.png", mode: "fit" } },
    ] },
    { id: "first", type: "ref", ref: "source" },
    { id: "second", type: "ref", ref: "source" },
  ] };
  const assets = new Map();
  const prepared = prepareOpenPencilRenderDocument(source);
  const editor = createOpenPencilEditor(source, {
    assets, preparedDocument: prepared, deferExternalInstances: true,
  });
  const graph = editor.graph;
  const authoredUpdates = [];
  editor.onEditorEvent("node:updated", (id) => authoredUpdates.push(id));
  editor.runDerivedGraphMutation(() =>
    hydrateOpenPencilGraphInstances(graph, prepared.document, ["first"]));
  assert.equal(graph.getNode("first/art").fills[0].visible, false);
  assets.set("images/art.png", { sha256: "a".repeat(64), bytes: new Uint8Array([1]) });
  assert.equal(refreshOpenPencilImageAssets(editor, prepared.document, assets), 2);
  assert.equal(editor.graph, graph);
  assert.deepEqual(authoredUpdates, []);
  assert.equal(graph.getNode("art").fills[0].imageHash, "a".repeat(64));
  assert.equal(graph.getNode("first/art").fills[0].imageHash, "a".repeat(64));
  editor.runDerivedGraphMutation(() =>
    hydrateOpenPencilGraphInstances(graph, prepared.document, ["second"]));
  assert.equal(graph.getNode("second/art").fills[0].imageHash, "a".repeat(64));
  assets.set("images/art.png", { sha256: "b".repeat(64), bytes: new Uint8Array([2]) });
  assert.equal(refreshOpenPencilImageAssets(editor, prepared.document, assets), 3);
  assert.equal(graph.getNode("second/art").fills[0].imageHash, "b".repeat(64));
  assets.delete("images/art.png");
  assert.equal(refreshOpenPencilImageAssets(editor, prepared.document, assets), 3);
  assert.equal(graph.getNode("second/art").fills[0].visible, false);
});

test("scene edits translate to lossless Penkra mutations", () => {
  assert.deepEqual(sceneUpdateToMutations("heading", { x: 12, text: "Hello", visible: false }), [
    { kind: "set-property", nodeId: "heading", property: "x", value: 12 },
    { kind: "set-property", nodeId: "heading", property: "enabled", value: false },
    { kind: "set-property", nodeId: "heading", property: "content", value: "Hello" },
  ]);
});

test("a selected frame edit does not serialize derived geometry onto untouched nodes", () => {
  const source = {
    version: "2.17",
    module: "web",
    children: [{
      id: "known-frame",
      type: "frame",
      width: 320,
      height: 180,
      children: [{ id: "untouched-child", type: "rectangle", width: 40, height: 20 }],
    }],
  };
  const editor = createOpenPencilEditor(source);
  editor.select(["known-frame"]);
  const knownBefore = sceneNodePropertySnapshot(editor.graph.getNode("known-frame"));

  assert.deepEqual(
    sceneEventToPenMutations(
      editor,
      source,
      "known-frame",
      { width: 322, x: 0, y: 0 },
      knownBefore,
    ),
    [{ kind: "set-property", nodeId: "known-frame", property: "width", value: 322 }],
  );
  assert.equal(Object.hasOwn(source.children[0].children[0], "x"), false);
  assert.equal(Object.hasOwn(source.children[0].children[0], "y"), false);
});

test("explicit history replay serializes an updated node regardless of later selection", () => {
  const source = {
    version: "2.17",
    children: [
      { id: "label", type: "text", content: "Before" },
      { id: "other", type: "frame", width: 100, height: 100 },
    ],
  };
  const editor = createOpenPencilEditor(source);
  const before = sceneNodePropertySnapshot(editor.graph.getNode("label"));
  editor.select(["other"]);

  assert.deepEqual(sceneEventToPenMutations(
    editor,
    source,
    "label",
    { text: "After" },
    before,
    { requireSelected: false },
  ), [{ kind: "set-property", nodeId: "label", property: "content", value: "After" }]);
});

test("an instance-descendant edit persists at its canonical Pencil descendants path", () => {
  const source = {
    version: "2.17",
    children: [
      {
        id: "row-component",
        type: "frame",
        children: [{ id: "row-label", type: "text", content: "Queued" }],
      },
      { id: "row-instance", type: "ref", ref: "row-component" },
    ],
  };
  const editor = createOpenPencilEditor(source);
  const nodeId = "row-instance/row-label";
  const node = editor.graph.getNode(nodeId);
  editor.select([nodeId]);
  const before = sceneNodePropertySnapshot(node);

  assert.deepEqual(sceneEventToPenMutations(
    editor,
    source,
    nodeId,
    { text: "Blocked" },
    before,
  ), [{
    kind: "set-property-path",
    nodeId: "row-instance",
    property: "descendants",
    path: ["row-label", "content"],
    value: "Blocked",
  }]);
});

test("new OpenPencil nodes use their exact authored sibling position", () => {
  const editor = createOpenPencilEditor({
    version: "2.17",
    children: [{ id: "frame", type: "frame", width: 320, height: 240, children: [] }],
  });
  const nodeId = editor.createShape("TEXT", 24, 32, 180, 40);
  const node = editor.graph.getNode(nodeId);

  assert.equal(node.index, undefined);
  assert.equal(sceneNodeInsertionMutation(editor, node).position, 1);
});

test("committing an existing text edit produces one source mutation from the session snapshot", () => {
  const source = {
    version: "2.17",
    children: [{ id: "label", type: "text", content: "Before", fontSize: 14 }],
  };
  const editor = createOpenPencilEditor(source);
  editor.select(["label"]);
  const before = sceneNodePropertySnapshot(editor.graph.getNode("label"));
  editor.graph.updateNode("label", { text: "After", width: 120 });

  assert.deepEqual(sceneTextEditCommitMutations(editor, source, "label", before), [
    { kind: "set-property", nodeId: "label", property: "width", value: 120 },
    { kind: "set-property", nodeId: "label", property: "content", value: "After" },
  ]);
});

test("committing a newly drawn text edit inserts its final semantic node", () => {
  const source = {
    version: "2.17",
    children: [{ id: "frame", type: "frame", width: 320, height: 240, children: [] }],
  };
  const editor = createOpenPencilEditor(source);
  const nodeId = editor.createShape("TEXT", 24, 32, 180, 40);
  editor.graph.updateNode(nodeId, { text: "Created in Canvas" });
  editor.select([nodeId]);

  assert.deepEqual(sceneTextEditCommitMutations(
    editor,
    source,
    nodeId,
    sceneNodePropertySnapshot(editor.graph.getNode(nodeId)),
  ), [{
    kind: "insert-node",
    node: {
      id: nodeId,
      type: "text",
      name: "Text",
      x: 24,
      y: 32,
      width: 180,
      height: 40,
      content: "Created in Canvas",
      fontFamily: "Inter",
      fontSize: 14,
      fontWeight: 400,
      marks: [],
      paragraphs: [{ from: 0, to: 17 }],
      fill: "#000000",
    },
    parentId: null,
    position: 1,
  }]);
});

test("rich-text edits persist style runs and remap nonvisual links in UTF-16 offsets", () => {
  const source = {
    version: "2.17",
    module: "web",
    children: [{
      id: "label",
      type: "text",
      content: "Go now",
      fontSize: 14,
      marks: [
        { type: "link", from: 0, to: 2, value: "https://example.com" },
        { type: "weight", from: 3, to: 6, value: 700 },
      ],
      paragraphs: [{ from: 0, to: 6, style: "body" }],
    }],
  };
  const editor = createOpenPencilEditor(source);
  editor.select(["label"]);
  const before = sceneNodePropertySnapshot(editor.graph.getNode("label"));
  editor.graph.updateNode("label", {
    text: "Go right now",
    styleRuns: [{
      start: 3,
      length: 5,
      style: { fontWeight: 700, italic: true, underline: false, textLanguage: "fr" },
    }],
  });

  assert.deepEqual(sceneTextEditCommitMutations(editor, source, "label", before), [
    { kind: "set-property", nodeId: "label", property: "content", value: "Go right now" },
    { kind: "set-property", nodeId: "label", property: "marks", value: [
      { type: "link", from: 0, to: 2, value: "https://example.com" },
      { type: "italic", from: 3, to: 8, value: true },
      { type: "lang", from: 3, to: 8, value: "fr" },
      { type: "underline", from: 3, to: 8, value: false },
      { type: "weight", from: 3, to: 8, value: 700 },
    ] },
    { kind: "set-property", nodeId: "label", property: "paragraphs", value: [
      { from: 0, to: 12, style: "body" },
    ] },
  ]);
});

test("scene text edits keep link marks non-inclusive at both boundaries", () => {
  const source = { content: "abcd", marks: [{ type: "link", from: 1, to: 3, value: "https://example.com" }] };
  assert.deepEqual(sceneStyleRunsToMarks({ text: "aXbcd", styleRuns: [] }, source, "abcd"), [
    { type: "link", from: 2, to: 4, value: "https://example.com" },
  ]);
  assert.deepEqual(sceneStyleRunsToMarks({ text: "abcXd", styleRuns: [] }, source, "abcd"), [
    { type: "link", from: 1, to: 3, value: "https://example.com" },
  ]);
});

test("paragraph split inherits the split style and merge keeps the second style", () => {
  const source = {
    version: "2.17",
    module: "web",
    children: [{
      id: "label",
      type: "text",
      content: "One",
      marks: [],
      paragraphs: [{ from: 0, to: 3, style: "body" }],
    }],
  };
  const editor = createOpenPencilEditor(source);
  editor.select(["label"]);
  const before = sceneNodePropertySnapshot(editor.graph.getNode("label"));
  editor.graph.updateNode("label", { text: "One\nTwo" });
  const split = sceneTextEditCommitMutations(editor, source, "label", before);
  assert.deepEqual(split.find((mutation) => mutation.property === "paragraphs").value, [
    { from: 0, to: 4, style: "body" },
    { from: 4, to: 7, style: "body" },
  ]);
  const mergeSource = { ...source, children: [{ ...source.children[0], content: "One\nTwo", paragraphs: [
    { from: 0, to: 4, style: "first" }, { from: 4, to: 7, style: "second" },
  ] }] };
  const mergeEditor = createOpenPencilEditor(mergeSource);
  const mergeBefore = sceneNodePropertySnapshot(mergeEditor.graph.getNode("label"));
  mergeEditor.graph.updateNode("label", { text: "OneTwo" });
  const merge = sceneTextEditCommitMutations(mergeEditor, mergeSource, "label", mergeBefore);
  assert.deepEqual(merge.find((mutation) => mutation.property === "paragraphs").value, [
    { from: 0, to: 6, style: "second" },
  ]);
});
