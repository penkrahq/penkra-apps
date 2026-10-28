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

test("opening two URLs without an explicit tab keeps the first tab's location", async () => {
  const tabs = [];
  const context = {
    tabs: {
      async open() {
        const tab = {
          id: `tab-${tabs.length + 1}`,
          async navigate(input) {
            this.location = input.state.url;
          },
        };
        tabs.push(tab);
        return tab;
      },
    },
  };
  assert.deepEqual(await openHandler({ url: "https://example.com/first" }, context), {
    tabId: "tab-1",
  });
  assert.deepEqual(await openHandler({ url: "https://example.com/second" }, context), {
    tabId: "tab-2",
  });
  assert.equal(tabs.length, 2);
  assert.equal(tabs[0].location, "https://example.com/first");
  assert.equal(tabs[1].location, "https://example.com/second");
});

test("opening with an explicit tab navigates it without creating another", async () => {
  let location;
  const result = await openHandler(
    { url: "https://example.com/target" },
    {
      tab: {
        id: "retained",
        async navigate(input) {
          location = input.state.url;
        },
      },
      tabs: {
        open() {
          assert.fail("An explicit target must not create a replacement");
        },
      },
    },
  );
  assert.deepEqual(result, { tabId: "retained" });
  assert.equal(location, "https://example.com/target");
});

test("a closed explicit target propagates TAB_NOT_FOUND without opening a replacement", async () => {
  await assert.rejects(
    openHandler(
      { url: "https://example.com" },
      {
        tab: {
          id: "closed",
          async navigate() {
            throw Object.assign(new Error("Closed tab"), { code: "TAB_NOT_FOUND" });
          },
        },
        tabs: {
          open() {
            assert.fail("A closed target must not create a replacement");
          },
        },
      },
    ),
    { code: "TAB_NOT_FOUND" },
  );
});
