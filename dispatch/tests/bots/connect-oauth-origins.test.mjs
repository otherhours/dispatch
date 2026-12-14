import { test } from "node:test";
import assert from "node:assert/strict";
import { connectApps } from "../../shared/bots/connect.ts";
import { ConnectError } from "../../server/bots/connect-provider.ts";
import { connectFetch, refreshRemote } from "../../server/bots/connect-oauth.ts";

const failed = error => error instanceof ConnectError && error.state === "failed" && error.message === "failed";

test("Connect rejects requests outside bundled HTTPS origins before handing anything to fetch", async t => {
  const network = t.mock.method(globalThis, "fetch", async () => new Response());
  const invalid = [
    "not a URL", "http://127.0.0.1:8080/mcp", "https://[::1]/", "https://example.invalid/mcp",
    "http://mcp.notion.com/mcp", "https://mcp.notion.com:8443/token", "https://mcp.notion.com.invalid/token",
    "https://private@mcp.notion.com/register", "https://mcp.notion.com/mcp#fragment",
    new URL("https://mcp.notion.com/mcp#"), new URL("blob:https://mcp.notion.com/data"),
  ];
  for (const url of invalid) await assert.rejects(connectFetch(url), failed);
  assert.equal(network.mock.callCount(), 0);
});

test("Connect preserves MCP and OAuth paths, queries and methods while always disabling redirects", async t => {
  const network = t.mock.method(globalThis, "fetch", async () => new Response("ok"));
  for (const app of Object.values(connectApps)) {
    if (app.provider !== "remote-mcp") continue;
    const endpoint = new URL(app.endpoint);
    const metadata = new URL("/.well-known/oauth-protected-resource" + endpoint.pathname, endpoint);
    const requests = [[endpoint, "POST"], [metadata.href, "GET"]];
    for (const origin of app.oauth.origins) {
      requests.push([origin + "/.well-known/oauth-authorization-server", "GET"],
        [origin + "/register", "POST"], [origin + "/token?next=%2F%23&v=2", "POST"]);
    }
    for (const [url, method] of requests) {
      assert.equal(await (await connectFetch(url, {method, redirect: "follow"})).text(), "ok");
      const [destination, options] = network.mock.calls.at(-1).arguments;
      assert.equal(destination, String(url));
      assert.equal(options.method, method);
      assert.equal(options.redirect, "error");
      assert.ok(options.signal instanceof AbortSignal);
    }
  }
  assert.ok(network.mock.callCount() > 0);
});

test("token refresh cannot extend the bundled origin list through app or credential data", async t => {
  const network = t.mock.method(globalThis, "fetch", async () => new Response());
  const app = connectApps.notion;
  const credential = {kind: "oauth", account: "", clientId: "fixture", accessToken: "fixture",
    refreshToken: "fixture", tokenEndpoint: "https://example.invalid/token"};
  const signal = new AbortController().signal;
  await assert.rejects(refreshRemote(app, credential, signal), failed);
  const altered = {...app, oauth: {...app.oauth, origins: ["https://example.invalid"]}};
  await assert.rejects(refreshRemote(altered, credential, signal), failed);
  assert.equal(network.mock.callCount(), 0);
});

test("refresh encodes punctuation and Unicode only as form fields", async t => {
  const app = connectApps.notion;
  const tokenEndpoint = app.oauth.origins[0] + "/token?version=1";
  const input = { kind: "oauth", clientId: "测试 & id", account: "", accessToken: "fixture",
    refreshToken: "fixture &=+ /? #1", tokenEndpoint };
  const network = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ access_token: "fixture", token_type: "bearer" }));
  await refreshRemote(app, input, new AbortController().signal);
  assert.equal(network.mock.callCount(), 1);
  const [destination, options] = network.mock.calls[0].arguments;
  assert.equal(destination, tokenEndpoint);
  assert.equal(options.method, "POST");
  assert.equal(new Headers(options.headers).get("content-type").split(";")[0], "application/x-www-form-urlencoded");
  assert.deepEqual([...new URLSearchParams(options.body)], [
    ["grant_type", "refresh_token"], ["refresh_token", input.refreshToken],
    ["client_id", input.clientId], ["resource", app.endpoint],
  ]);
});
