import assert from "node:assert/strict";
import { test } from "node:test";
import { findInAppScripts, readAppScript } from "../client/web/app-script.ts";

const web = "https://app.example";
const expo = "/_expo/static/js/web/";
const chunk = expo + "html-" + "a".repeat(32) + ".js";

function renderer(t, href = web + "/h/desk") {
  globalThis.location = { href };
  t.after(() => { delete globalThis.location; delete globalThis.document; });
  return t.mock.method(globalThis, "fetch", async (path) => ({ ok: true, url: new URL(path, location.href).href, text: async () => "app" }));
}

test("Expo scripts stay on the page origin, including desktop and mounted web builds", async (t) => {
  const fetch = renderer(t);
  for (const [page, src, expected] of [
    [web + "/h/desk", expo + "entry.web.js", web + expo + "entry.web.js"],
    [web + "/", "./_expo/static/js/web/entry.js", web + expo + "entry.js"],
    [web + "/h/desk", web + expo + "entry.js", web + expo + "entry.js"],
    [web + "/studio/h/desk", "/studio" + chunk, web + "/studio" + chunk],
    ["paseo://app/#/h/desk", chunk, "paseo://app" + chunk],
    ["http://127.0.0.1:4200/", "/bundle.js", "http://127.0.0.1:4200/bundle.js"],
  ]) {
    location.href = page;
    assert.equal(await readAppScript(src, src.endsWith(chunk) ? "mermaid" : "entry"), "app");
    assert.deepEqual(fetch.mock.calls.at(-1).arguments, [new URL(expected).pathname, {
      mode: "same-origin", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
    }]);
  }
});

test("unexpected origins, credentials, ambiguous URLs and non-assets never cause a request", async (t) => {
  const fetch = renderer(t);
  for (const src of [
    null, "", "https://[", "//other.example" + chunk, "https://app.example:444" + chunk,
    "https://user@app.example" + chunk, "http://app.example" + chunk,
    "blob:" + web + chunk, "file://" + chunk, "data:text/javascript,noop", "paseo://app" + chunk,
    "./_expo/static/js/web/entry.js", web + "//bad.example" + chunk, "/bundle.js", "/api/users.js", "/different" + chunk, expo + "nested/app.js", expo + "page.html",
    expo + "../index.js", expo + "%2e%2e/app.js", expo + "code\\app.js", chunk + "?v=1", chunk + "#hash",
  ]) assert.equal(await readAppScript(src), undefined, src);
  for (const src of [expo + "entry.js", expo + "html-123.js", "/assets/" + chunk.split("/").at(-1)]) {
    assert.equal(await readAppScript(src, "mermaid"), undefined);
  }
  location.href = "paseo://app/";
  assert.equal(await readAppScript("paseo://external" + chunk, "mermaid"), undefined);
  for (const page of ["paseo://other/", "file:///index.html", "https://user@app.example/"]) {
    location.href = page;
    assert.equal(await readAppScript(chunk), undefined);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("untrusted responses are never read and an invalid script cannot hide a valid one", async (t) => {
  const fetch = renderer(t);
  const text = t.mock.fn();
  for (const response of [{ ok: false }, { ok: true, redirected: true }, { ok: true, url: web + "/other" }]) {
    fetch.mock.mockImplementationOnce(async () => ({ ...response, text }));
    assert.equal(await readAppScript(chunk, "mermaid"), undefined);
  }
  assert.equal(text.mock.callCount(), 0);
  globalThis.document = { querySelectorAll: () => ["https://[", "/api", web + expo + "entry.js"].map(src => ({ getAttribute: () => src })) };
  assert.equal(await findInAppScripts(source => source, "test"), "app");
  assert.equal(fetch.mock.callCount(), 4);
});
