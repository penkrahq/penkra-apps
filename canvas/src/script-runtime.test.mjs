import assert from "node:assert/strict";
import test from "node:test";
import { executeCanvasScript } from "./script-runtime.mjs";

test("removing a still-used component property fails without a partial edit", async () => {
  const source = { version: "2.17", children: [
    { id: "field", type: "frame", properties: { filled: { type: "boolean", default: false } }, children: [
      { id: "label", type: "text", content: "Text", visible: { op: "eq", arg: { prop: "filled" }, value: true } },
    ] },
    { id: "instance", type: "ref", ref: "field", props: { filled: true } },
  ] };
  await assert.rejects(() => executeCanvasScript(source, 'Update("#field", { properties: {} });'), /still has a condition/u);
  await assert.rejects(() => executeCanvasScript(source, 'Replace("#field", { type: "frame", properties: {}, children: [{ id: "label", type: "text", content: "Text", visible: { op: "eq", arg: { prop: "filled" }, value: true } }] });'), /still has a condition/u);
  source.children[0].children[0] = { id: "label", type: "text", content: "Text", bind: { enabled: "$props.filled" } };
  await assert.rejects(() => executeCanvasScript(source, 'Update("#field", { properties: {} });'), /still binds removed property/u);
  source.children[0].children[0] = { id: "label", type: "text", content: "Text", fill: [
    { value: "#111111" }, { value: "#ffffff", when: { props: { filled: true } } },
  ] };
  await assert.rejects(() => executeCanvasScript(source, 'Update("#field", { properties: {} });'), /still has a conditional value/u);
  assert.deepEqual(source.children[1].props, { filled: true });
});

test("execute scripts edit only their private JSON document", async () => {
  const source = {
    version: "2.15",
    children: [
      { id: "heading", type: "text", content: "Before", fill: "#111111" },
    ],
  };
  const result = await executeCanvasScript(
    source,
    `Update("#heading", { content: "After" });
     Print(Get("#heading")[0].path);
     return { changedId: "heading" };`,
  );

  assert.equal(source.children[0].content, "Before");
  assert.equal(result.document.children[0].content, "After");
  assert.deepEqual(result.prints, ["heading"]);
  assert.deepEqual(result.result, { changedId: "heading" });
  assert.deepEqual(result.touchedNodeIds, ["heading"]);
});

test("Get exposes host-computed source bounds and problems without allowing mutation", async () => {
  const result = await executeCanvasScript(
    { version: "2.15", children: [{ id: "heading", type: "text", content: "Hello" }] },
    `const context = Get("#heading")[0];
     try { context.node.content = "Changed"; } catch {}
     Print({ bounds: context.bounds, problems: context.problems });
     return { path: context.path, content: Get(context)[0].node.content };`,
    {
      heading: {
        bounds: { x: 10, y: 20, width: 100, height: 24 },
        problems: [{ kind: "text-fill", nodeId: "heading" }],
      },
    },
  );
  assert.deepEqual(result.prints, [
    {
      bounds: { x: 10, y: 20, width: 100, height: 24 },
      problems: [{ kind: "text-fill", nodeId: "heading" }],
    },
  ]);
  assert.deepEqual(result.result, { path: "heading", content: "Hello" });
  assert.deepEqual(result.touchedNodeIds, []);
});

test("execute scripts cannot reach host services", async () => {
  const result = await executeCanvasScript(
    { version: "2.15", children: [] },
    "return { fetch: typeof fetch, penkra: typeof penkra, process: typeof process, timer: typeof setTimeout };",
  );
  assert.deepEqual(result.result, {
    fetch: "undefined",
    penkra: "undefined",
    process: "undefined",
    timer: "undefined",
  });
});

test("execute scripts reject invalid and oversized code", async () => {
  await assert.rejects(
    executeCanvasScript(
      { version: "2.15", children: [] },
      "throw new Error('stop')",
    ),
    /Canvas script failed: stop/,
  );
  await assert.rejects(
    executeCanvasScript({ version: "2.15", children: [] }, "x".repeat(100_001)),
    /100001 bytes; the limit is 100000 bytes\. Split the edit into smaller documents\.execute calls/,
  );
  await assert.rejects(
    executeCanvasScript(
      { version: "2.15", children: [] },
      "for (let index = 0; index <= 1000; index += 1) Print(index);",
    ),
    /Print is limited to 1,000 entries/,
  );
});

test("Canvas script rejects invalid hierarchy and identity at the mutation boundary", async () => {
  const document = {
    version: "2.17",
    children: [{ id: "screen", type: "frame", children: [] }],
  };
  await assert.rejects(
    executeCanvasScript(document, "Insert(null, { id: 'broken' });"),
    /requires a non-empty type/u,
  );
  await assert.rejects(
    executeCanvasScript(
      document,
      'Insert("#screen", { id: "input", type: "rectangle", children: [{ id: "label", type: "text", content: "Name" }] });',
    ),
    /cannot contain children; use a frame or group/u,
  );
  await assert.rejects(
    executeCanvasScript(
      document,
      'Insert("#screen", { id: "card", type: "frame", children: [{ id: "screen", type: "text", content: "Duplicate" }] });',
    ),
    /Node screen already exists/u,
  );
  await assert.rejects(
    executeCanvasScript(
      document,
      'Update("#screen", { children: [{ id: "duplicate", type: "text" }, { id: "duplicate", type: "text" }] });',
    ),
    /Node duplicate already exists/u,
  );
  await assert.rejects(
    executeCanvasScript(
      document,
      'Insert(null, { id: "shape", type: "rectangle" }); Move("#screen", "#shape");',
    ),
    /cannot contain children; use a frame or group/u,
  );
});

test("Update validates a replacement child tree before applying it", async () => {
  const document = {
    version: "2.17",
    children: [
      {
        id: "container",
        type: "frame",
        children: [{ id: "old-label", type: "text", content: "Old" }],
      },
      { id: "outside-label", type: "text", content: "Outside" },
    ],
  };
  const result = await executeCanvasScript(
    document,
    `Update("#container", {
      children: [
        { id: "new-label", type: "text", content: "New" },
        { id: "new-shape", type: "rectangle", width: 20, height: 20 }
      ]
    });
    return Get("#container")[0].node.children.map((child) => child.id);`,
  );

  assert.deepEqual(result.result, ["new-label", "new-shape"]);
  assert.deepEqual(result.document.children[0].children.map((child) => child.id), [
    "new-label",
    "new-shape",
  ]);
  await assert.rejects(
    executeCanvasScript(
      document,
      'Update("#container", { children: [{ id: "outside-label", type: "text" }] });',
    ),
    /Node outside-label already exists/u,
  );
});
