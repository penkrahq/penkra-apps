import assert from "node:assert/strict";
import test from "node:test";

import { registerAppsOperations } from "./operations.js";

function harness(overrides = {}) {
  const handlers = new Map();
  const installed = [
    {
      id: "com.example.canvas",
      spaceId: "personal",
      slug: "canvas",
      name: "Canvas",
      summary: "Create designs.",
      version: "1.2.0",
    },
  ];
  const calls = [];
  const openedApps = [];
  const installations = {
    getState: async () => ({
      installed: [
        ...installed,
        {
          id: "com.example.other",
          spaceId: "other",
          slug: "other",
          name: "Other",
          summary: "Another Space.",
          version: "1.0.0",
        },
        {
          id: "com.example.hidden",
          spaceId: "personal",
          slug: "hidden",
          name: "Hidden",
          summary: "Unavailable here.",
          version: "1.0.0",
        },
      ],
      spaces: [
        { appId: "com.example.canvas", spaceId: "personal", enabled: true },
        { appId: "com.example.hidden", spaceId: "personal", enabled: false },
        { appId: "com.example.other", spaceId: "other", enabled: true },
      ],
    }),
    installRegistry: async (input) => (calls.push(["install", input]), { installed }),
    updateRegistry: async (input) => (calls.push(["update", input]), { installed }),
    uninstall: async (input) => (calls.push(["uninstall", input]), { installed: [] }),
    removeData: async (input) => (calls.push(["remove-data", input]), { installed }),
    ...overrides,
  };
  const unregister = registerAppsOperations({
    installations,
    operations: {
      handle: (key, handler) => {
        handlers.set(key, handler);
        return () => handlers.delete(key);
      },
    },
  });
  return {
    calls,
    handlers,
    unregister,
    invoke: (key, input, spaceId = "personal", callerKind = "agent", context = {}) =>
      handlers.get(key)(input, {
        invocation: { spaceId },
        caller: { kind: callerKind },
        tabs: { open: async () => ({ id: "apps-tab" }) },
        apps: {
          open: async ({ slug }) => {
            openedApps.push(slug);
            return { id: `${slug}-tab` };
          },
        },
        ...context,
      }),
    openedApps,
  };
}

test("rejects installation mutations from another App", async () => {
  const app = harness();
  await assert.rejects(
    app.invoke(
      "installations.uninstall",
      { appId: "com.example.canvas", retainData: true },
      "personal",
      "app",
    ),
    /cannot change installations/,
  );
  assert.deepEqual(app.calls, []);
});

test("requires explicit update grants and rejects self-management", async () => {
  const app = harness();
  await assert.rejects(
    app.invoke("installations.update", { slug: "canvas", version: "2.0.0" }),
    /Operation input must be an object/,
  );
  await assert.rejects(
    app.invoke("installations.uninstall", { appId: "com.penkra.apps", retainData: true }),
    /cannot manage its own installation/,
  );
});
