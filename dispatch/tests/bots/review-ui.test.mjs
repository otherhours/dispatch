import assert from "node:assert/strict";
import { test } from "node:test";

test("changing a model or permission does not clear a provider error", async () => {
  const { changedAgentConfigError } = await import("../../client/bots/review-content.ts");
  const previous = { provider: "codex", model: "old", modeId: "ask" };
  assert.equal(changedAgentConfigError("botProviderUnavailable", previous, { ...previous, model: "new" }), false);
  assert.equal(changedAgentConfigError("botProviderUnavailable", previous, { ...previous, modeId: "auto" }), false);
  assert.equal(changedAgentConfigError("botProviderUnavailable", previous, { provider: "claude" }), true);
  assert.equal(changedAgentConfigError("botProviderUnavailable", previous, null), true);
  assert.equal(changedAgentConfigError("botModelUnavailable", previous, { ...previous, model: "new" }), true);
  assert.equal(changedAgentConfigError("botModeUnavailable", previous, { ...previous, model: "new" }), false);
});

test("edits show signed line changes and omit unchanged sections", async () => {
  const { textDiff } = await import("../../client/bots/review-content.ts");
  assert.deepEqual(textDiff(
    "name: weekly\ndescription: Before\n1\n2\n3\n4\n5\n6\n7\n8\nKeep the summary.\n",
    "name: weekly\ndescription: After\n1\n2\n3\n4\n5\n6\n7\n8\nKeep the summary.\nAdd next steps.\n",
  ), [
    { kind: "context", text: "name: weekly" },
    { kind: "remove", text: "description: Before" },
    { kind: "add", text: "description: After" },
    { kind: "context", text: "1" },
    { kind: "context", text: "2" },
    { kind: "context", text: "3" },
    { kind: "gap" },
    { kind: "context", text: "7" },
    { kind: "context", text: "8" },
    { kind: "context", text: "Keep the summary." },
    { kind: "add", text: "Add next steps." },
  ]);
});

test("Skill preview separates YAML metadata from Markdown instructions", async () => {
  const { skillMarkdownPreview } = await import("../../client/bots/review-content.ts");
  const markdown = "# Weekly review\r\n\r\n- Check today's items.\r\n---\r\n";
  assert.deepEqual(skillMarkdownPreview(
    "---\r\n{ name: weekly, description: Review weekly items, license: MIT }\r\n---\r\n" + markdown,
  ), {
    metadata: [["name", "weekly"], ["description", "Review weekly items"], ["license", "MIT"]],
    body: markdown,
  });
  assert.deepEqual(skillMarkdownPreview(markdown), { body: markdown });
  assert.deepEqual(skillMarkdownPreview("---\nname: [\n---\n# Instructions"), {
    metadata: "name: [", body: "# Instructions",
  });
});

test("edits preserve blank lines, line endings and whole-file additions or deletions", async () => {
  const { textDiff } = await import("../../client/bots/review-content.ts");
  assert.deepEqual(textDiff("", ""), []);
  assert.deepEqual(textDiff("", "a\r\n\r\n"), [
    { kind: "add", text: "a" },
    { kind: "add", text: "" },
  ]);
  assert.deepEqual(textDiff("a\n", ""), [{ kind: "remove", text: "a" }]);
  assert.deepEqual(textDiff("a\n", "a"), [
    { kind: "remove", text: "a" },
    { kind: "add", text: "a" },
  ]);
  assert.deepEqual(textDiff("a\r\nx\r\nb\r\n", "a\r\ny\r\nb\r\n"), [
    { kind: "context", text: "a" },
    { kind: "remove", text: "x" },
    { kind: "add", text: "y" },
    { kind: "context", text: "b" },
  ]);
});

test("large edit timeouts show the entire replacement without a partial diff", async (t) => {
  const { textDiff } = await import("../../client/bots/review-content.ts");
  let now = 0;
  t.mock.method(Date, "now", () => (now += 101));
  const left = ["same", ...Array(150).fill("old")];
  const right = ["same", ...Array(150).fill("new")];
  assert.deepEqual(textDiff(left.join("\n"), right.join("\n")), [
    ...left.map(text => ({ kind: "remove", text })),
    ...right.map(text => ({ kind: "add", text })),
  ]);
});
