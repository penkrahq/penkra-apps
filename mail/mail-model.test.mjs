import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeHtml } from "./mail-model.mjs";

test("escapeHtml neutralises markup", () => {
  assert.equal(escapeHtml('<img src=x onerror="1">'), "&lt;img src=x onerror=&quot;1&quot;&gt;");
});
