import assert from "node:assert/strict";
import test from "node:test";
import { escapeHtml } from "./explorer-model.mjs";

test("HTML escaping protects generated tree markup", () => {
  assert.equal(escapeHtml('a&<"'), "a&amp;&lt;&quot;");
});
