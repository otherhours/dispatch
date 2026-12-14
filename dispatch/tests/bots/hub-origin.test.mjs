import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { listHubTriggers, readHubExecutionResult, readHubKey } from "../../server/bots/hub-triggers.ts";

const execution = {
  hubOrigin: "https://hub.example.test:8443",
  executionId: randomUUID(), daemonId: randomUUID(), runId: randomUUID(),
  organizationId: randomUUID(), triggerId: randomUUID(), configurationDigest: "a".repeat(64),
};
const apiKey = "fixture-read-key";
const disconnected = { message: "HUB_NOT_CONNECTED" };

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), "bots-hub-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const save = origin => writeFile(join(dir, "hub-read.json"), JSON.stringify({ origin, apiKey }));
  const request = t.mock.method(globalThis, "fetch", async () => Response.json({ state: "pending" }));
  return { dir, save, request };
}

test("execution checks use the saved Hub origin, key and fixed endpoint", async t => {
  const { dir, save, request } = await setup(t);
  for (const origin of [execution.hubOrigin, "https://hub.internal", "http://localhost:8080", "http://127.0.0.1", "http://[::1]:1234"]) {
    await save(origin + "/");
    const hubOrigin = origin.toUpperCase();
    assert.equal(await readHubKey(dir, hubOrigin), apiKey);
    assert.deepEqual(await readHubExecutionResult(dir, { ...execution, hubOrigin }), { state: "pending" });
    const [address, options] = request.mock.calls.at(-1).arguments;
    const url = new URL(address);
    assert.equal(url.origin, origin);
    assert.equal(url.pathname, "/api/v1/trigger-execution");
    const { executionId, daemonId, runId } = execution;
    assert.deepEqual(Object.fromEntries(url.searchParams), { executionId, daemonId, runId });
    assert.equal(options.headers.Authorization, "Bearer " + apiKey);
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
  }
});

test("stale or invalid execution metadata cannot make a request", async t => {
  const { dir, save, request } = await setup(t);
  await assert.rejects(readHubExecutionResult(dir, execution), disconnected);
  await save(execution.hubOrigin);
  for (const hubOrigin of [
    "https://other.example.test:8443", "https://hub.example.test", "https://user@hub.example.test:8443",
    execution.hubOrigin + "/path", execution.hubOrigin + "?key=value", execution.hubOrigin + "#fragment",
  ]) {
    await assert.rejects(readHubExecutionResult(dir, { ...execution, hubOrigin }), disconnected);
    await assert.rejects(readHubKey(dir, hubOrigin), disconnected);
  }
  for (const field of ["executionId", "daemonId", "runId"]) {
    await assert.rejects(readHubExecutionResult(dir, { ...execution, [field]: "bad id" }), disconnected);
  }
  await save("https://new.example.test");
  await assert.rejects(readHubExecutionResult(dir, execution), disconnected);
  assert.equal(request.mock.callCount(), 0);
});

test("matching unsafe Hub configuration is rejected before execution reads or trigger discovery", async t => {
  const { dir, save, request } = await setup(t);
  for (const origin of [
    "http://hub.example.test", "http://localhost.example.test", "ftp://hub.example.test",
    "file:///tmp/hub", "https://user:pass@hub.example.test", "https://hub.example.test/subpath",
    "https://hub.example.test?secret", "https://hub.example.test#fragment", "not an origin",
  ]) {
    await save(origin);
    await assert.rejects(readHubExecutionResult(dir, { ...execution, hubOrigin: origin }), disconnected);
    await assert.rejects(readHubKey(dir, origin), disconnected);
    await assert.rejects(listHubTriggers({ origin, apiKey, daemonId: execution.daemonId }), disconnected);
  }
  assert.equal(request.mock.callCount(), 0);
});
