import assert from "node:assert/strict";
import test from "node:test";
import { decodeJson, encodeJson } from "./codec.mjs";
import {
  createDocumentModel,
  createDocumentOperationUpdates,
  encodeState,
  encodeUpdate,
} from "./document-model.mjs";

function response(status, value) {
  return { status, headers: {}, body: value === null ? new Uint8Array() : encodeJson(value) };
}

function readableDocumentAccount(source, requests) {
  const model = createDocumentModel(source);
  const state = encodeState(model);
  model.doc.destroy();
  return {
    async request(request) {
      requests.push(request);
      if (request.path === "/projects/document-1?chunked=auto") {
        return response(200, {
          id: "document-1",
          title: "Design",
          access: "owner",
          ownerAccountId: "account-1",
          snapshot: { throughSequence: 7, state, projection: source },
          updates: [],
        });
      }
      if (request.path === "/projects/document-1/blobs") return response(200, { items: [] });
      if (request.path === "/projects/document-1/updates?afterSequence=7") {
        return response(200, {
          requiresSnapshot: false,
          latestSequence: 7,
          hasMore: false,
          updates: [],
        });
      }
      throw new Error(`Unexpected request ${request.method} ${request.path}`);
    },
    subscribe() {},
  };
}

test("read-only execute reports real inspection without advancing the source sequence", async () => {
  const handlers = new Map();
  const requests = [];
  const source = {
    version: "2.15",
    children: [
      { id: "frame", type: "frame", x: 10, y: 20, width: 200, height: 100, children: [] },
    ],
  };
  const original = structuredClone(source);
  globalThis.penkra = {
    account: readableDocumentAccount(source, requests),
    operations: { handle: (name, handler) => handlers.set(name, handler) },
  };
  await import(`./operations.mjs?read-test=${Date.now()}`);
  const result = await handlers.get("documents.execute")({
    documentId: "document-1",
    code: 'Print(Get("#frame")[0].bounds); return "frame";',
  });

  assert.equal(result.changed, false);
  assert.equal(result.issueSummary.inspected, true);
  assert.equal(result.operationId, null);
  assert.equal(result.sequence, 7);
  assert.deepEqual(result.touchedNodeIds, []);
  assert.equal(result.prints[0].width, 200);
  assert.equal(requests.some((request) => request.method === "POST"), false);
  assert.deepEqual(source, original);
  const repeated = await handlers.get("documents.execute")({
    documentId: "document-1",
    code: 'return Get("#frame")[0].node.id;',
  });
  assert.equal(repeated.result, "frame");
  assert.equal(repeated.issueSummary.inspected, false);
  assert.equal(
    requests.filter((request) => request.path === "/projects/document-1?chunked=auto").length,
    1,
  );
  assert.equal(
    requests.filter((request) => request.path === "/projects/document-1/updates?afterSequence=7").length,
    1,
  );
});

test("a projection-based edit rehydrates once and rejects a newer authoritative sequence", async () => {
  const handlers = new Map();
  const requests = [];
  const source = {
    version: "2.15",
    children: [
      { id: "frame", type: "frame", name: "Before", x: 0, y: 0, width: 120, height: 80, children: [] },
    ],
  };
  const model = createDocumentModel(source);
  const state = encodeState(model);
  model.doc.destroy();
  let metadataReads = 0;
  globalThis.penkra = {
    account: {
      async request(request) {
        requests.push(request);
        if (request.path === "/projects/document-1?chunked=auto") {
          metadataReads += 1;
          return response(200, {
            id: "document-1",
            title: "Design",
            access: "owner",
            ownerAccountId: "account-1",
            snapshot: {
              throughSequence: metadataReads === 1 ? 7 : 8,
              state,
              projection: source,
            },
            updates: [],
          });
        }
        if (request.path === "/projects/document-1/blobs") return response(200, { items: [] });
        throw new Error(`Unexpected request ${request.method} ${request.path}`);
      },
      subscribe() {},
    },
    operations: { handle: (name, handler) => handlers.set(name, handler) },
  };
  await import(`./operations.mjs?conflict-test=${Date.now()}`);

  await assert.rejects(
    handlers.get("documents.execute")({
      documentId: "document-1",
      code: 'Update("#frame", { name: "After" });',
    }),
    (error) => error.code === "CANVAS_DOCUMENT_CONFLICT",
  );

  assert.equal(metadataReads, 2);
  assert.equal(requests.some((request) => (request.method ?? "GET") === "POST"), false);
});

test("execute converts a durable SVG asset into an atomic editable-path copy", async () => {
  const handlers = new Map();
  const requests = [];
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#2563eb"/></svg>',
  );
  const descriptor = {
    path: "images/logo.svg",
    sha256: "f".repeat(64),
    size: svg.byteLength,
    mimeType: "image/svg+xml",
  };
  const source = {
    version: "2.17",
    children: [{
      id: "logo",
      type: "rectangle",
      name: "Placed logo",
      width: 100,
      height: 100,
      fill: { type: "image", url: descriptor.path, mode: "fit" },
    }],
  };
  const model = createDocumentModel(source);
  const state = encodeState(model);
  model.doc.destroy();
  globalThis.penkra = {
    account: {
      async request(request) {
        requests.push(request);
        if (request.path === "/projects/document-1?chunked=auto") {
          return response(200, {
            id: "document-1",
            title: "Design",
            access: "owner",
            ownerAccountId: "account-1",
            assets: [descriptor],
            snapshot: { throughSequence: 7, state, projection: source },
            updates: [],
          });
        }
        if (request.path === "/projects/document-1/blobs") return response(200, { items: [descriptor] });
        if (request.path === `/projects/document-1/blobs/${descriptor.sha256}?offset=0`) {
          return response(200, { bytes: svg.toString("base64"), complete: true });
        }
        if (request.path === "/projects/document-1/updates") return response(200, { sequence: 8 });
        if (request.path === "/projects/document-1/snapshots") return response(200, { throughSequence: 8 });
        throw new Error(`Unexpected request ${request.method} ${request.path}`);
      },
      subscribe() {},
    },
    operations: { handle: (name, handler) => handlers.set(name, handler) },
  };
  await import(`./operations.mjs?svg-convert-test=${Date.now()}`);

  const result = await handlers.get("documents.execute")({
    documentId: "document-1",
    code: 'return ConvertSvgToVectors("#logo");',
  });

  assert.equal(result.changed, true);
  assert.deepEqual(result.svgConversions, [{
    sourceNodeId: "logo",
    createdNodeId: "logo-editable",
    shapeCount: 1,
    mode: "copy",
    fidelity: "exact",
    warnings: [],
  }]);
  const snapshot = decodeJson(requests.find((request) => request.path === "/projects/document-1/snapshots").body).projection;
  assert.equal(snapshot.children[0].fill.url, descriptor.path);
  assert.equal(snapshot.children[1].id, "logo-editable");
  assert.equal(snapshot.children[1].children[0].type, "path");
});

test("invalid execute output fails before any shared update or snapshot write", async () => {
  const handlers = new Map();
  const requests = [];
  globalThis.penkra = {
    account: readableDocumentAccount({ version: "2.15", children: [] }, requests),
    operations: { handle: (name, handler) => handlers.set(name, handler) },
  };
  await import(`./operations.mjs?invalid-test=${Date.now()}`);

  await assert.rejects(
    handlers.get("documents.execute")({
      documentId: "document-1",
      code: 'Insert(null, { id: "broken" });',
    }),
    /requires a non-empty type/,
  );
  assert.equal(requests.some((request) => request.method === "POST"), false);
});

test("a failed post-commit snapshot does not turn a saved edit into a failed execute", async () => {
  const handlers = new Map();
  const requests = [];
  const base = readableDocumentAccount({ version: "2.17", children: [
    { id: "hero", type: "frame", width: 100, height: 100, children: [] },
  ] }, requests);
  globalThis.penkra = {
    account: {
      ...base,
      async request(request) {
        if (request.method === "GET") return base.request(request);
        requests.push(request);
        if (request.path === "/projects/document-1/updates") return response(200, { sequence: 8 });
        if (request.path === "/projects/document-1/snapshots") throw new TypeError("fetch failed");
        throw new Error(`Unexpected request ${request.method} ${request.path}`);
      },
    },
    operations: { handle: (name, handler) => handlers.set(name, handler) },
  };
  await import(`./operations.mjs?post-commit-test=${Date.now()}`);
  const previousWarn = console.warn;
  console.warn = () => {};
  try {
    const result = await handlers.get("documents.execute")({
      documentId: "document-1", code: 'Update("#hero", { x: 5 });',
    });
    assert.equal(result.changed, true);
    assert.equal(result.sequence, 8);
    assert.equal(requests.filter((request) => request.path === "/projects/document-1/updates").length, 1);
    assert.equal(requests.filter((request) => request.path === "/projects/document-1/snapshots").length, 1);
  } finally { console.warn = previousWarn; }
});

test("execute uploads a direct image before committing its durable asset path", async () => {
  const handlers = new Map();
  const requests = [];
  const source = {
    version: "2.15",
    children: [
      { id: "hero", type: "frame", x: 0, y: 0, width: 400, height: 240, children: [] },
    ],
  };
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlY7iQAAAAASUVORK5CYII=",
    "base64",
  );
  const base = readableDocumentAccount(source, requests);
  globalThis.penkra = {
    account: {
      ...base,
      async request(request) {
        if (request.path.startsWith("/projects/document-1/blobs/") && request.path.includes("?offset=")) {
          requests.push(request);
          return response(200, { bytes: png.toString("base64"), complete: true });
        }
        if ((request.method ?? "GET") === "GET") return base.request(request);
        requests.push(request);
        if (request.path === "/projects/document-1/blobs/uploads") {
          const input = decodeJson(request.body);
          return response(200, {
            status: "ready",
            blob: {
              path: input.path,
              sha256: input.sha256,
              size: input.size,
              mimeType: input.mimeType,
            },
          });
        }
        if (request.path === "/projects/document-1/updates") {
          return response(200, { sequence: 8 });
        }
        if (request.path === "/projects/document-1/snapshots") {
          return response(200, { throughSequence: 8 });
        }
        throw new Error(`Unexpected request ${request.method} ${request.path}`);
      },
    },
    operations: { handle: (name, handler) => handlers.set(name, handler) },
  };
  await import(`./operations.mjs?image-test=${Date.now()}`);
  const result = await handlers.get("documents.execute")({
    documentId: "document-1",
    code: `Update("#hero", { fill: { type: "image", mode: "fill", url: "data:image/png;base64,${png.toString("base64")}" } }); TakeScreenshot(["#hero"]);`,
  });

  assert.equal(result.structuredContent.changed, true);
  assert.equal(result.structuredContent.sequence, 8);
  assert.match(result.structuredContent.operationId, /^[0-9a-f-]{36}$/u);
  assert.equal(result.content[0].mimeType, "image/png");
  const uploadIndex = requests.findIndex(
    (request) => request.path === "/projects/document-1/blobs/uploads",
  );
  const updateIndex = requests.findIndex(
    (request) => request.path === "/projects/document-1/updates",
  );
  assert.ok(uploadIndex >= 0 && updateIndex > uploadIndex);
  const updateBody = decodeJson(requests[updateIndex].body);
  assert.equal(updateBody.operation.id, result.structuredContent.operationId);
  assert.equal(typeof updateBody.operation.inverseUpdate, "string");
  assert.ok(updateBody.operation.inverseUpdate.length > 0);
  const snapshotStart = requests.find(
    (request) => request.path === "/projects/document-1/snapshots",
  );
  const projection = decodeJson(snapshotStart.body).projection;
  assert.match(projection.children[0].fill.url, /^images\/[a-f0-9]{64}\.png$/u);
});

test("documents.undo applies the backend's exact inverse and snapshots the restored document", async () => {
  const handlers = new Map();
  const requests = [];
  const operationId = "aa9a67db-63bf-4cba-937b-f9f0406eecb4";
  const original = {
    version: "2.15",
    children: [
      { id: "frame", type: "frame", name: "Original", x: 0, y: 0, width: 120, height: 80, children: [] },
    ],
  };
  const changed = {
    version: "2.15",
    children: [
      { id: "frame", type: "frame", name: "Changed", x: 0, y: 0, width: 120, height: 80, children: [] },
    ],
  };
  const changedModel = createDocumentModel(changed);
  const inverse = createDocumentOperationUpdates(changedModel, original).forward;
  const state = encodeState(changedModel);
  changedModel.doc.destroy();
  globalThis.penkra = {
    account: {
      async request(request) {
        requests.push(request);
        if (request.path === "/projects/document-1?chunked=auto") {
          return response(200, {
            id: "document-1",
            title: "Design",
            access: "owner",
            ownerAccountId: "account-1",
            snapshot: { throughSequence: 8, state, projection: changed },
            updates: [],
          });
        }
        if (request.path === "/projects/document-1/blobs") return response(200, { items: [] });
        if (request.path === "/projects/document-1/undo") {
          return response(200, {
            sequence: 9,
            duplicate: false,
            operationId,
            update: encodeUpdate(inverse),
          });
        }
        if (request.path === "/projects/document-1/snapshots") {
          return response(200, { throughSequence: 9 });
        }
        throw new Error(`Unexpected request ${request.method} ${request.path}`);
      },
      subscribe() {},
    },
    operations: { handle: (name, handler) => handlers.set(name, handler) },
  };
  await import(`./operations.mjs?undo-test=${Date.now()}`);

  const result = await handlers.get("documents.undo")({
    documentId: "document-1",
    operationId,
  });

  assert.deepEqual(result, { documentId: "document-1", operationId, changed: true, sequence: 9 });
  const undoRequest = requests.find((request) => request.path === "/projects/document-1/undo");
  assert.match(decodeJson(undoRequest.body).clientUpdateId, /^[0-9a-f-]{36}$/u);
  assert.deepEqual(
    { ...decodeJson(undoRequest.body), clientUpdateId: "<uuid>" },
    { operationId, expectedSequence: 8, clientUpdateId: "<uuid>" },
  );
  const snapshotStart = requests.find(
    (request) => request.path === "/projects/document-1/snapshots",
  );
  assert.equal(decodeJson(snapshotStart.body).throughSequence, 9);
  const projection = decodeJson(snapshotStart.body).projection;
  assert.deepEqual(projection, original);
});
