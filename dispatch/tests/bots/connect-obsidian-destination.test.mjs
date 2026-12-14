import assert from "node:assert/strict";
import { test } from "node:test";
import { connectObsidian, obsidianProvider } from "../../server/bots/connect-obsidian.ts";
import { connectApps } from "../../shared/bots/connect.ts";

test("Obsidian search keeps punctuation and Unicode in a single query value at the local service", async (t) => {
  const previous = process.env.no_proxy;
  process.env.no_proxy = "127.0.0.1";
  t.after(() => {
    if (previous === undefined) delete process.env.no_proxy;
    else process.env.no_proxy = previous;
  });

  const calls = [];
  t.mock.method(globalThis, "fetch", async (input, options) => {
    calls.push({ url: new URL(input), options });
    return Response.json(calls.length === 1
      ? { authenticated: true, service: "Obsidian Local REST API", versions: { self: "5.6.0" } }
      : []);
  });
  const signal = new AbortController().signal;
  const credential = await connectObsidian("fixture-key", signal);
  const query = "Café + 计划 / Q&A? #1 = 100% &maxResults=70";
  const result = await obsidianProvider.read(connectApps.obsidian, credential, "search_obsidian_notes", { query }, { root: "", signal });
  assert.deepEqual(result, []);
  assert.equal(calls.length, 2);
  const [status, search] = calls;
  assert.equal(status.url.href, "http://127.0.0.1:27123/");
  assert.equal(search.url.origin, status.url.origin);
  assert.equal(search.url.pathname, "/search/simple/");
  assert.equal(search.url.hash, "");
  assert.deepEqual([...search.url.searchParams], [
    ["query", query], ["contextLength", "100"], ["maxResults", "20"], ["maxMatchesPerFile", "5"],
  ]);
  assert.equal(search.options.method, "POST");
  for (const { options } of calls) {
    assert.equal(options.headers.get("Authorization"), "Bearer fixture-key");
    assert.equal(options.redirect, "error");
    assert.ok(options.dispatcher);
  }
});
