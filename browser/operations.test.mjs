import assert from "node:assert/strict";
import { test } from "node:test";

let openHandler;
globalThis.penkra = {
  operations: {
    handle(key, handler) {
      assert.equal(key, "tab.open");
      openHandler = handler;
    },
  },
};
await import("./operations.js");
delete globalThis.penkra;

test("opening a URL creates a sibling tab even when a Browser tab is selected", async () => {
  let opened;
  const result = await openHandler(
    { url: "https://example.com" },
    {
      tab: {
        id: "selected-tab",
        navigate() {
          throw new Error("The selected tab must not be navigated");
        },
      },
      tabs: {
        open(input) {
          opened = input;
          return { id: "new-tab" };
        },
      },
    },
  );

  assert.deepEqual(opened, {
    route: "/",
    state: { url: "https://example.com" },
  });
  assert.deepEqual(result, { tabId: "new-tab" });
});
