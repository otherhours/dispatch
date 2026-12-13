import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { t } from "../client/i18n.ts";

// Exercise both hover handlers without launching a browser or loading a provider.
function element(tagName) {
  const properties = new Map();
  return {
    tagName, children: [], handlers: {},
    style: { setProperty: (key, value) => properties.set(key, value), getPropertyValue: (key) => properties.get(key) },
    appendChild(child) { this.children.push(child); },
    setAttribute() {},
    addEventListener(type, listener) { this.handlers[type] = listener; },
    getBoundingClientRect: () => ({ top: 0, bottom: 40, left: 0, right: 80, height: 40 }),
    set innerHTML(_) { assert.fail("A tooltip must never parse HTML"); },
  };
}

test("provider and model hovers reuse a bold heading and literal text, including markup characters", () => {
  const source = readFileSync(new URL("../client/web/model-picker.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source + "\nexport { wireRail };", {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const picker = {};
  runInNewContext(outputText, {
    exports: picker, document: { createElement: element },
    require: () => ({ Platform: { OS: "web" }, t }),
  });
  const pop = element("div");
  const rail = element("div");
  pop.querySelector = () => null;
  picker.wireRail(pop, rail);
  const [tip] = pop.children;
  const [title, detail] = tip.children;
  assert.deepEqual(tip.children.map(el => el.tagName), ["b", "span"]);

  const provider = { ...element("button"), textContent: 'Alpha & <Beta> "Plus"', getAttribute: () => "true" };
  rail.handlers.mouseover({ target: { closest: () => provider } });
  assert.equal(title.textContent, t("web.newChatsOnly"));
  assert.equal(detail.textContent, t("web.providerStays", { provider: t("web.itsProvider"), name: provider.textContent }));
  assert.equal(tip.style.getPropertyValue("display"), "block");

  const children = [
    { textContent: "Model <small> & Co", scrollWidth: 180, clientWidth: 80 },
    { textContent: "Compare <b>levels</b> & precision" },
  ];
  const row = { ...element("div"), querySelector: () => ({ children }) };
  pop.handlers.mouseover({ target: { closest: () => row } });
  assert.deepEqual(tip.children.map(el => el.textContent), children.map(el => el.textContent));
  children.pop();
  pop.handlers.mouseover({ target: { closest: () => row } });
  assert.equal(detail.textContent, "");
  rail.handlers.mouseleave();
  assert.equal(tip.style.getPropertyValue("display"), "none");
});
