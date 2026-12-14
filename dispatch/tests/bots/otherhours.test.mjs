import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryAgentConfig } from "../../server/bots/agent-config.ts";
import { createAppleAppsProvider } from "../../server/bots/connect-apple.ts";

test("Default stays automatic. Restricted memory never falls back.", async () => {
  const calls = [];
  const catalog = {
    listAvailable: async () => ({ providers: ["a", "b"].map(provider => ({ provider, available: true })) }),
    listModels: async (provider) => { calls.push(provider); return { models: [{ id:"model" }] }; },
  };
  assert.equal((await memoryAgentConfig(catalog, ".")).provider, "a/model");
  assert.equal((await memoryAgentConfig(catalog, ".", "b")).provider, "b/model");
  for (const id of [null, "", "unavailable"]) assert.equal(await memoryAgentConfig(catalog, ".", id), null);
  assert.deepEqual(calls, ["a","b"]);
  assert.equal(await memoryAgentConfig({...catalog, listModels: async () => ({models:[]})}, ".", "b"), null);
});
test("Apple helper is unavailable even with saved credentials", async () => {
  const provider = createAppleAppsProvider(() => { throw new Error("No file access expected"); });
  assert.equal(await provider.inspect(), "platform_unsupported");
  await assert.rejects(provider.read());
});
