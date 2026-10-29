import assert from "node:assert/strict";
import test from "node:test";

const PLAYBOOK_ID = "11111111-1111-4111-8111-111111111111";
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

test.beforeEach(() => requests.splice(0));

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
