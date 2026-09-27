import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SourceExcerpt } from "../src/features/plans/components/SourceExcerpt.tsx";

const render = (text: string) => renderToStaticMarkup(createElement(SourceExcerpt, { text }));
test("source excerpts render links, lists and tables instead of literal Markdown", () => {
  const html = render("**Documents**\n\n- Read [instructions](https://example.com)\n\n| Item | Note |\n| --- | --- |\n| Form | Required |");
  assert.match(html, /<strong>Documents<\/strong>/);
  assert.match(html, /<ul>/);
  assert.match(html, /href="https:\/\/example.com"/);
  assert.match(html, /overflow-x-auto/);
  assert.match(html, /<table/);
  assert.doesNotMatch(html, /\[instructions\]/);
});
test("portal errors are identified and preserved in a closed disclosure", () => {
  const html = render("The iView has timed out. It is now displaying expired content from the cache.");
  assert.match(html, /portal error or expired session/);
  assert.match(html, /<details><summary[^>]*>Show captured text/);
  assert.doesNotMatch(html, /<details open/);
  assert.match(html, /The iView has timed out/);
});
test("untrusted excerpts do not execute HTML, unsafe links or load remote images", () => {
  const html = render('<script>alert(1)</script>\n\n[unsafe](javascript:alert)\n\n![tracking](https://example.com/pixel.png)');
  assert.doesNotMatch(html, /<script|href="javascript:|<img/);
});
