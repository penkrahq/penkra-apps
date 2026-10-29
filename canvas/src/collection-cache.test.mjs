import assert from "node:assert/strict";
import test from "node:test";

import { readCollectionCache, writeCollectionCache } from "./collection-cache.mjs";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test("collection caches are account scoped and malformed entries are ignored", () => {
  const storage = memoryStorage();
  writeCollectionCache(storage, "account-1", {
    documents: [], folders: [], recentFolders: [], folderCollections: new Map(),
  });

  assert.equal(readCollectionCache(storage, "account-2"), null);
  storage.setItem("canvas.collections.v1.account-2", "not-json");
  assert.equal(readCollectionCache(storage, "account-2"), null);
});
