import assert from "node:assert/strict";
import test from "node:test";

import { createCanvasApi } from "./canvas-api.mjs";

test("Canvas retries a transient read transport failure but never replays a write", async () => {
  let reads = 0;
  let writes = 0;
  const api = createCanvasApi({ account: {
    request: async ({ method }) => {
      if (method === "GET") {
        reads++;
        if (reads === 1) throw new TypeError("fetch failed");
        return response(200, { items: [], pageInfo: { nextCursor: null } });
      }
      writes++;
      throw new TypeError("fetch failed");
    },
  } });
  assert.deepEqual((await api.listDocuments()).items, []);
  assert.equal(reads, 2);
  await assert.rejects(api.renameDocument("doc", "New"), (error) =>
    error.code === "CANVAS_TRANSPORT_FAILURE" &&
    error.message.includes("PATCH /projects/doc") && error.cause?.message === "fetch failed");
  assert.equal(writes, 1);
});

test("Canvas API keeps recoverable and permanent document deletion separate", async () => {
  const calls = [];
  const api = createCanvasApi({
    account: {
      request: async (input) => {
        calls.push(input);
        return response(200, { id: "document-id" });
      },
      subscribe: async () => () => undefined,
    },
  });

  await api.deleteDocument("document-id");
  await api.restoreDocument("document-id");
  await api.permanentlyDeleteDocument("document-id");

  assert.deepEqual(calls.map(({ path, method }) => [path, method]), [
    ["/projects/document-id", "DELETE"],
    ["/projects/document-id/restore", "POST"],
    ["/projects/document-id/permanent", "DELETE"],
  ]);
});

test("Canvas snapshots use one direct Account-data request when the exact body fits", async () => {
  const calls = [];
  const api = createCanvasApi({
    account: {
      request: async (input) => {
        calls.push(input);
        return response(201, { throughSequence: 9 });
      },
      subscribe: async () => () => undefined,
    },
  });
  const source = { version: "2.15", children: [] };

  await api.createSnapshot("document-id", {
    throughSequence: 9,
    state: "AQ==",
    source,
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, "/projects/document-id/snapshots");
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(JSON.parse(new TextDecoder().decode(calls[0].body)), {
    throughSequence: 9,
    state: "AQ==",
    projection: source,
  });
});

test("Canvas uses multipart snapshots when the direct state field exceeds its contract", async () => {
  const calls = [];
  const api = createCanvasApi({
    account: {
      request: async (input) => {
        calls.push(input);
        if (input.path.endsWith("/snapshot-uploads")) {
          return response(201, { uploadId: "upload-id", chunkSize: 32 * 1024 * 1024 });
        }
        if (input.path.endsWith("/parts")) return response(201, { receivedBytes: 1 });
        if (input.path.endsWith("/complete")) return response(201, { throughSequence: 9 });
        throw new Error(`Unexpected request ${input.path}`);
      },
      subscribe: async () => () => undefined,
    },
  });

  await api.createSnapshot("document-id", {
    throughSequence: 9,
    state: "A".repeat(11_200_004),
    source: { version: "2.15", children: [] },
  });

  assert.equal(calls[0].path, "/projects/document-id/snapshot-uploads");
  assert.deepEqual(
    calls.filter((call) => call.path.endsWith("/parts"))
      .map((call) => JSON.parse(new TextDecoder().decode(call.body)).kind),
    ["projection", "state"],
  );
  assert.equal(calls.at(-1).path, "/projects/snapshot-uploads/upload-id/complete");
});

test("execution hydrates a document with pending updates from one metadata request", async () => {
  const source = { version: "2.17", children: [] };
  const projectionBytes = new TextEncoder().encode(JSON.stringify(source));
  const stateBytes = Uint8Array.from([1, 2, 3]);
  const calls = [];
  const api = createCanvasApi({
    account: {
      request: async (input) => {
        calls.push(input.path);
        if (input.path === "/projects/document?chunked=auto") {
          return response(200, {
            id: "document",
            snapshot: {
              throughSequence: 7,
              chunked: true,
              projectionBytes: projectionBytes.byteLength,
              stateBytes: stateBytes.byteLength,
            },
            updates: [{ sequence: 8, update: "AQ==" }],
          });
        }
        if (input.path === "/projects/document/snapshots/7/content?kind=projection&offset=0") {
          return response(200, {
            bytes: Buffer.from(projectionBytes).toString("base64"),
            totalBytes: projectionBytes.byteLength,
            complete: true,
          });
        }
        if (input.path === "/projects/document/snapshots/7/content?kind=state&offset=0") {
          return response(200, {
            bytes: Buffer.from(stateBytes).toString("base64"),
            totalBytes: stateBytes.byteLength,
            complete: true,
          });
        }
        throw new Error(`Unexpected request ${input.path}`);
      },
      subscribe: async () => () => undefined,
    },
  });

  const loaded = await api.getDocumentForExecution("document");

  assert.equal(loaded.projectionOnly, false);
  assert.deepEqual(loaded.payload.snapshot.source, source);
  assert.equal(loaded.payload.snapshot.state, Buffer.from(stateBytes).toString("base64"));
  assert.equal(calls.filter((path) => path === "/projects/document?chunked=auto").length, 1);
  assert.deepEqual(new Set(calls.slice(1)), new Set([
    "/projects/document/snapshots/7/content?kind=projection&offset=0",
    "/projects/document/snapshots/7/content?kind=state&offset=0",
  ]));
  assert.equal(calls.some((path) => path.endsWith("/blobs")), false);
});

test("Canvas uploads every multipart byte under the exact Pencil asset path", async () => {
  const calls = [];
  const replies = [
    { status: "uploading", uploadId: "upload-id", chunkSize: 2 },
    { part: 1 },
    { part: 2 },
    { status: "ready", blob: { sha256: "hash" } },
  ];
  const api = createCanvasApi({
    account: {
      request: async (input) => ({
        status: input.path.endsWith("/complete") ? 200 : 201,
        headers: {},
        body: new TextEncoder().encode(JSON.stringify((calls.push(input), replies.shift()))),
      }),
      subscribe: async () => () => undefined,
    },
  });
  const result = await api.uploadAsset("project-id", {
    path: "../shared/hero.png",
    sha256: "hash",
    mimeType: "image/png",
    bytes: Uint8Array.of(1, 2, 3),
  });
  assert.deepEqual(result, { sha256: "hash", path: "../shared/hero.png" });
  assert.deepEqual(JSON.parse(new TextDecoder().decode(calls[0].body)), {
    path: "../shared/hero.png",
    sha256: "hash",
    size: 3,
    mimeType: "image/png",
  });
  assert.deepEqual(
    calls.slice(1, 3).map((call) => JSON.parse(new TextDecoder().decode(call.body))),
    [{ part: 1, bytes: "AQI=" }, { part: 2, bytes: "Aw==" }],
  );
});

test("Canvas reassembles bounded asset ranges", async () => {
  const replies = [
    { bytes: "AQI=", complete: false },
    { bytes: "Aw==", complete: true },
  ];
  const api = createCanvasApi({
    account: {
      request: async () => ({
        status: 200,
        headers: {},
        body: new TextEncoder().encode(JSON.stringify(replies.shift())),
      }),
      subscribe: async () => () => undefined,
    },
  });
  assert.deepEqual(
    await api.readAsset("project-id", { sha256: "hash", size: 3 }),
    Uint8Array.of(1, 2, 3),
  );
});

function response(status, value) {
  return {
    status,
    headers: {},
    body: new TextEncoder().encode(JSON.stringify(value)),
  };
}
