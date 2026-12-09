import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeHtml } from "./mail-model.mjs";

test("escapeHtml neutralises markup", () => {
  assert.equal(escapeHtml('<img src=x onerror="1">'), "&lt;img src=x onerror=&quot;1&quot;&gt;");
});

import { htmlToText, messageText } from "./mail-model.mjs";
test("an HTML-only message reads as text with its links", () => {
  const html = `<html><head><style>p{}</style></head><body><p>You're invited&nbsp;to test <b>Penkra</b>.</p><a href="https://testflight.apple.com/v1/invite/abc">View in TestFlight</a><br>Thanks &amp; bye</body></html>`;
  assert.equal(htmlToText(html), "You're invited to test Penkra.\nView in TestFlight (https://testflight.apple.com/v1/invite/abc)\nThanks & bye");
  assert.equal(messageText({ text: "", html }), htmlToText(html));
  assert.equal(messageText({ text: " plain ", html }), "plain");
  assert.equal(messageText({}), "");
});
