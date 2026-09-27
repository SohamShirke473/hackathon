import { test } from "node:test";
import assert from "node:assert/strict";
import type { Site } from "../src/modules/civic/providers.ts";
process.env.AUTH_MODE = "local-test";
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "fatal";
const { WebRetrieval } = await import("../src/modules/civic/providers.ts");
class TestRetrieval extends WebRetrieval { override async registry(): Promise<Site[]> { return []; } }
const text = "Fictional source text for provider contract testing. ".repeat(5);

test("Exa content requests retrieve bounded page text without crawling subpages", async t => {
  let requested = false;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.exa.ai/contents");
    const body = JSON.parse(String(init.body));
    assert.equal(body.subpages, 0);
    assert.equal(body.text.maxCharacters, 6000);
    assert.equal(body.summary, undefined);
    requested = true;
    return Response.json({ results: [
      { id: "https://example.com/", url: "https://example.com/", title: "Example", text },
      { url: "https://example.org/", title: "Unrequested", text },
      { url: "https://example.com/summary", summary: "Generated summaries are not evidence" },
    ] });
  });
  const result = await new TestRetrieval({ exaKey: "test" }).preview(["https://example.com/"], AbortSignal.timeout(5000));
  assert.ok(requested);
  assert.equal(result.length, 1);
  assert.equal(result[0].provider, "exa");
  assert.equal(result[0].markdown, text);
  assert.ok(result[0].partial);
});

test("guarded Firecrawl reserves before billing and disables automatic PDF parsing and proxy escalation", async t => {
  let reserved = false;
  let usage: number | null | undefined;
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.ok(reserved);
    const body = JSON.parse(String(init.body));
    assert.deepEqual(body.parsers, []);
    assert.equal(body.proxy, "basic");
    assert.equal(body.timeout, 20000);
    assert.deepEqual(body.formats, ["markdown"]);
    assert.equal(body.actions, undefined);
    return Response.json({ success: true, data: { markdown: text, metadata: { title: "Example", creditsUsed: 1 } } });
  });
  const source = await new TestRetrieval({ firecrawlKey: "test" }).extract("https://example.com/", AbortSignal.timeout(5000), {
    beforeRequest: async () => { reserved = true; }, onUsage: async credits => { usage = credits; },
  });
  assert.equal(usage, 1);
  assert.equal(source.provider, "firecrawl");
});

test("a denied Firecrawl reservation prevents any provider request", async t => {
  let requested = false;
  t.mock.method(globalThis, "fetch", async () => { requested = true; throw new Error("Unexpected request"); });
  await assert.rejects(new TestRetrieval({ firecrawlKey: "test" }).extract("https://example.com/", AbortSignal.timeout(5000), {
    beforeRequest: async () => { throw new Error("Credits exhausted"); }, onUsage: async () => {},
  }), /Credits exhausted/);
  assert.equal(requested, false);
});

test("missing Firecrawl billing metadata is reported as unknown, never zero", async t => {
  let usage: number | null | undefined;
  t.mock.method(globalThis, "fetch", async () => Response.json({ success: true, data: { markdown: text, metadata: {} } }));
  await new TestRetrieval({ firecrawlKey: "test" }).extract("https://example.com/", AbortSignal.timeout(5000), {
    beforeRequest: async () => {}, onUsage: async credits => { usage = credits; },
  });
  assert.equal(usage, null);
});
