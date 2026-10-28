import assert from "node:assert/strict";
import * as FS from "node:fs/promises";
import test from "node:test";

const PLAYBOOK_ID = "11111111-1111-4111-8111-111111111111";
const COLLECTION_ID = "22222222-2222-4222-8222-222222222222";
const GRANT_ID = "33333333-3333-4333-8333-333333333333";
const handlers = new Map();
const requests = [];

globalThis.penkra = {
  models: {
    async listPossible() {
      return [{
        provider: "codex",
        model: "gpt-5.6-sol",
        name: "GPT-5.6-Sol",
        options: [{
          key: "reasoningEffort",
          valueType: "string",
          allowedValues: ["low", "medium", "high"],
          allowsCustomValue: false,
        }],
      }];
    },
  },
  account: {
    async request(input) {
      requests.push(input);
      if (input.method === "GET" && input.path === `/playbooks/${PLAYBOOK_ID}`) {
        return {
          status: 200,
          body: new TextEncoder().encode(JSON.stringify({
            title: "Weekly review",
            description: "Existing description",
            body: "# Existing",
            tags: ["existing"],
            apps: ["canvas"],
            models: [{ provider: "codex", model: "existing-model" }],
            files: [{ path: "reference.md", content: "Existing file" }],
          })),
        };
      }
      return {
        status: 200,
        body: new TextEncoder().encode(JSON.stringify({ ok: true })),
      };
    },
  },
  operations: {
    handle(key, handler) {
      handlers.set(key, handler);
    },
  },
};

await import("./operations.js");
const manifest = JSON.parse(
  await FS.readFile(new URL("./penkra-app.json", import.meta.url), "utf8"),
);

test.beforeEach(() => requests.splice(0));

test("registers every declared Playbooks operation", () => {
  assert.deepEqual(
    [...handlers.keys()].sort(),
    manifest.operations.map((operation) => operation.key).sort(),
  );
});

test("creates a complete Playbook draft through Account data", async () => {
  await handlers.get("create")({
    title: "Weekly review",
    body: "# Instructions",
    models: [{ provider: "codex", model: "gpt-5.6-sol" }],
    files: [{ path: "reference.md", content: "Supporting context" }],
  });

  assert.equal(requests[0].path, "/playbooks");
  assert.equal(requests[0].method, "POST");
  assert.deepEqual(JSON.parse(new TextDecoder().decode(requests[0].body)), {
    title: "Weekly review",
    body: "# Instructions",
    models: [{ provider: "codex", model: "gpt-5.6-sol" }],
    files: [{ path: "reference.md", content: "Supporting context" }],
  });
});

test("rejects guessed model identities against the host catalog", async () => {
  await assert.rejects(
    handlers.get("create")({
      title: "Guessed models",
      body: "# Instructions",
      models: [{ provider: "openai", model: "gpt-5" }],
    }),
    { code: "INVALID_MODEL_TARGET" },
  );
  assert.equal(requests.length, 0);
});

test("rejects model options not declared by the host catalog", async () => {
  await assert.rejects(
    handlers.get("create")({
      title: "Invalid effort",
      body: "# Instructions",
      models: [{
        provider: "codex",
        model: "gpt-5.6-sol",
        options: { reasoningEffort: "extreme" },
      }],
    }),
    { code: "INVALID_MODEL_OPTION" },
  );
  assert.equal(requests.length, 0);
});

test("updates supplied fields while preserving the complete existing content", async () => {
  await handlers.get("update")({
    playbook: `playbooks://playbook/${PLAYBOOK_ID}`,
    body: "# Updated",
    tags: ["review"],
  });

  assert.equal(requests[0].path, `/playbooks/${PLAYBOOK_ID}`);
  assert.equal(requests[0].method, "GET");
  assert.equal(requests[1].path, `/playbooks/${PLAYBOOK_ID}`);
  assert.equal(requests[1].method, "PATCH");
  assert.deepEqual(JSON.parse(new TextDecoder().decode(requests[1].body)), {
    title: "Weekly review",
    description: "Existing description",
    body: "# Updated",
    tags: ["review"],
    apps: ["canvas"],
    models: [{ provider: "codex", model: "existing-model" }],
    files: [{ path: "reference.md", content: "Existing file" }],
  });
});

test("maps publication, visibility, deletion, and access operations", async () => {
  const path = `playbooks://playbook/${PLAYBOOK_ID}`;
  await handlers.get("set-publication")({ playbook: path, lifecycle: "published" });
  await handlers.get("set-visibility")({ playbook: path, visibility: "public" });
  await handlers.get("access.list")({ playbook: path });
  await handlers.get("access.grant")({ playbook: path, email: "editor@example.com", role: "editor" });
  await handlers.get("access.revoke")({ playbook: path, grant: GRANT_ID });
  await handlers.get("delete")({ playbook: path });

  assert.deepEqual(requests.map(({ path: requestPath, method }) => [requestPath, method]), [
    [`/playbooks/${PLAYBOOK_ID}/publication`, "PUT"],
    [`/playbooks/${PLAYBOOK_ID}/visibility`, "PUT"],
    [`/playbooks/${PLAYBOOK_ID}/grants`, "GET"],
    [`/playbooks/${PLAYBOOK_ID}/grants`, "POST"],
    [`/playbooks/${PLAYBOOK_ID}/grants/${GRANT_ID}`, "DELETE"],
    [`/playbooks/${PLAYBOOK_ID}`, "DELETE"],
  ]);
});

test("maps collection membership, ordering, and access operations", async () => {
  const collection = `playbooks://collection/${COLLECTION_ID}`;
  const playbook = `playbooks://playbook/${PLAYBOOK_ID}`;
  await handlers.get("collections.create")({ title: "Sales", visibility: "private" });
  await handlers.get("collections.update")({ collection, description: "Sales procedures" });
  await handlers.get("collections.add")({ collection, playbook, position: 0 });
  await handlers.get("collections.reorder")({ collection, playbooks: [playbook] });
  await handlers.get("collections.remove")({ collection, playbook });
  await handlers.get("collections.access.list")({ collection });
  await handlers.get("collections.access.grant")({ collection, email: "viewer@example.com", role: "viewer" });
  await handlers.get("collections.access.revoke")({ collection, grant: GRANT_ID });
  await handlers.get("collections.delete")({ collection });

  assert.deepEqual(requests.map(({ path, method }) => [path, method]), [
    ["/playbooks/collections", "POST"],
    [`/playbooks/collections/${COLLECTION_ID}`, "PATCH"],
    [`/playbooks/collections/${COLLECTION_ID}/items`, "POST"],
    [`/playbooks/collections/${COLLECTION_ID}/order`, "PUT"],
    [`/playbooks/collections/${COLLECTION_ID}/items/${PLAYBOOK_ID}`, "DELETE"],
    [`/playbooks/collections/${COLLECTION_ID}/grants`, "GET"],
    [`/playbooks/collections/${COLLECTION_ID}/grants`, "POST"],
    [`/playbooks/collections/${COLLECTION_ID}/grants/${GRANT_ID}`, "DELETE"],
    [`/playbooks/collections/${COLLECTION_ID}`, "DELETE"],
  ]);
});

test("rejects an invalid access grant ID before sending a request", async () => {
  await assert.rejects(
    handlers.get("access.revoke")({ playbook: PLAYBOOK_ID, grant: "not-a-grant" }),
    { code: "INVALID_PLAYBOOKS_GRANT" },
  );
  assert.equal(requests.length, 0);
});
