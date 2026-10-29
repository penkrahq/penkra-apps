import assert from "node:assert/strict";
import test from "node:test";

import { renderMarkdown } from "./ui-model.mjs";

test("renders bounded Markdown without trusting raw HTML or unsafe links", () => {
  const html = renderMarkdown("# Hello\n\n- **Safe**\n\n[Docs](https://example.com)\n\n[Bad](javascript:alert(1))\n\n<script>alert(1)</script>");
  assert.match(html, /<h1>Hello<\/h1>/);
  assert.match(html, /<strong>Safe<\/strong>/);
  assert.match(html, /href="https:\/\/example.com"/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});
