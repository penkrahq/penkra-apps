import assert from "node:assert/strict";
import test from "node:test";

import { createOperationDocumentStore } from "./operation-document-store.mjs";
import { createDocumentModel, encodeState, mutate, restoreDocumentModel } from "./document-model.mjs";

test("does not expose a retained document after access removal", async () => {
  let loads = 0;
  const denied = Object.assign(new Error("Forbidden"), { status: 403 });
  const api = {
    async getDocumentForExecution() {
      loads += 1;
      return { payload: documentPayload(documentSource("Private"), 7), projectionOnly: false };
    },
    async listUpdates() { throw denied; },
  };
  const store = createOperationDocumentStore(api);

  await store.run("document", () => undefined);
  await assert.rejects(store.run("document", () => assert.fail("retained state was exposed")), denied);
  await store.run("document", () => undefined);
  assert.equal(loads, 2);
  store.clear();
});

function documentSource(name) {
  return {
    version: "2.17",
    children: [{ id: "frame", type: "frame", name, width: 100, height: 80, children: [] }],
  };
}

function documentPayload(source, sequence) {
  const model = createDocumentModel(source);
  const state = encodeState(model);
  model.doc.destroy();
  return {
    snapshot: { throughSequence: sequence, state, projection: source },
    updates: [],
  };
}

function projectionPayload(source, sequence) {
  return {
    snapshot: { throughSequence: sequence, projection: source, source },
    updates: [],
  };
}
