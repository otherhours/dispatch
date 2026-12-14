import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, stat, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PluginOpenScreenInput } from "@getpaseo/plugin/client";
import { rateAgentCommand, recordDraft } from "../client/usage/form-route";
import { usageFormModelsRpc } from "../shared/usage/usage";
import { createFormStore } from "../server/usage/form-store";
import {
  exportEvidence, formChangeRpc, formGetRpc, formSchema, MAX_RATINGS, modelProvider,
  sampleSize, summarize, WINDOW_MS, type Rating, type Result,
} from "../shared/usage/form";

const now = Date.UTC(2026, 11, 13);
const result: Result = { provider: "codex", model: "demo/v1.2+chat:local", role: "Builder", outcome: "firstPass" };
function rating(overrides: Partial<Rating> = {}): Rating {
  return { ...result, at: now, id: randomUUID(), ...overrides };
}

function checkSummary() {
  assert.equal(modelProvider("agy"), "antigravity");
  assert.equal(modelProvider("unknown"), undefined);
  assert.deepEqual(exportEvidence([], now), { evidence: [] });
  const records = [
    rating({ at: now - WINDOW_MS }),
    rating({ at: now - WINDOW_MS - 1 }), // expired
    rating({ at: now + 1 }), // future
    rating({ outcome: "reworked" }),
    rating({ outcome: "failed", at: now - 50 }),
    rating({ role: "Designer", at: now - 30 }),
    rating({ provider: "antigravity", model: "demo", at: now - 10 }),
    rating({ provider: "claude", outcome: "failed" }),
  ];
  const groups = summarize(records, now);
  assert.equal(groups.length, 4);
  assert.equal(sampleSize(groups[0]), 3);
  assert.deepEqual(groups[0], {
    provider: "codex", model: result.model, role: "Builder",
    firstPass: 1, reworked: 1, failed: 1, updatedAt: new Date(now).toISOString(),
  });
  // Copy only explicitly allowed aggregate fields, even if a caller has additional metadata.
  const withMetadata = records.map(row => ({ ...row, prompt: "private", project: "private", costUsd: 123 }));
  const exported = exportEvidence(withMetadata, now);
  assert.deepEqual(exported.evidence.map(item => item.role), ["Builder", "Builder", "Designer"]);
  assert.equal(exported.evidence[1].provider, "antigravity");
  assert.deepEqual(exported.evidence[0], groups[0]);
  assert.ok(!JSON.stringify(exported).includes("private"));
  const many = Array.from({ length: 56 }, (_, i) => rating({ model: "model-" + i, at: now - i }));
  const capped = exportEvidence(many.reverse(), now).evidence;
  assert.equal(capped.length, 50);
  assert.equal(capped[0].model, "model-0");
  assert.equal(capped[49].model, "model-49");
}

function checkContracts() {
  const record = { action: "record", revision: "empty", result };
  for (const fields of [
    { provider: "agy" }, { role: "Owner" }, { outcome: "possibly" }, { prompt: "private" }, { at: now },
    ...["default", "unknown", "AUTO", "", "x".repeat(161), "private info", "https://example.invalid", "/path"].map(model => ({ model })),
  ]) {
    assert.ok(!formChangeRpc.input.safeParse({ ...record, result: { ...result, ...fields } }).success);
  }
  assert.ok(!formChangeRpc.input.safeParse({ ...record, path: "elsewhere" }).success);
  assert.ok(!formChangeRpc.input.safeParse({ action: "clear" }).success);
  assert.ok(!formGetRpc.input.safeParse({ sessionId: "private" }).success);
  const model = { agent: "codex", model: "demo", totalTokens: 100, costUsd: 0, costSource: "unpriced" };
  const preview = usageFormModelsRpc.output.parse({ scanning: false, models: [{ ...model, session: "private", project: "private" }] });
  assert.deepEqual(preview.models, [model]);
  const one = rating();
  assert.ok(!formSchema.safeParse({ revision: randomUUID(), ratings: [one, one] }).success);
}

function checkRateAgent() {
  const command = rateAgentCommand();
  assert.equal(command.context, "agent");
  const opens: PluginOpenScreenInput[] = [];
  const openScreen = (input: PluginOpenScreenInput) => { opens.push(input); };
  const agent = {
    id: "private-agent", workspaceId: "private-project", title: "private-title", cwd: "/private",
    labels: { role: "Reviewer" }, provider: "codex", model: "demo-model",
  };
  command.onSelect({ agent, openScreen });
  command.onSelect({ agent, openScreen });
  command.onSelect({ agent: { ...agent, provider: "unsupported" }, openScreen });
  command.onSelect({ agent: { ...agent, provider: "agy", model: null }, openScreen });
  command.onSelect({ agent: { ...agent, model: "private prompt" }, openScreen });
  assert.deepEqual(opens, [
    { screenId: "form", params: { record: "1", provider: "codex", model: "demo-model" } },
    { screenId: "form", params: { record: "2", provider: "codex", model: "demo-model" } },
    { screenId: "form", params: { record: "3" } },
    { screenId: "form", params: { record: "4", provider: "antigravity" } },
    { screenId: "form", params: { record: "5", provider: "codex" } },
  ]);
  assert.equal(recordDraft({}), null);
  assert.equal(recordDraft({ record: "private", provider: "codex" }), null);
  assert.deepEqual(recordDraft({ record: "1", provider: "codex", model: "demo-model", role: "Reviewer", outcome: "firstPass", session: "private" }), opens[0].params);
  assert.deepEqual(recordDraft({ record: "4", provider: "unknown", model: "demo-model" }), { record: "4" });
  assert.deepEqual(recordDraft({ record: "5", provider: "codex", model: "auto" }), { record: "5", provider: "codex" });
}

async function checkStorage() {
  const root = await mkdtemp(join(tmpdir(), "usage-form-"));
  const dir = join(root, "data");
  const path = join(dir, "task-ratings.json");
  let clock = now;
  const store = createFormStore(dir, () => clock);
  try {
    const empty = await store.get();
    assert.deepEqual(formGetRpc.output.parse(empty), { revision: "empty", ratings: [], now });
    const add = { action: "record", result, revision: empty.revision } as const;
    const [one, duplicate] = await Promise.all([store.change(add), store.change(add)]);
    assert.equal(formChangeRpc.output.parse(one).saved, true);
    assert.equal(duplicate.saved, false);
    assert.deepEqual(duplicate.form, one.form);
    assert.equal(one.form.ratings.length, 1);
    assert.deepEqual(await createFormStore(dir, () => clock).get(), one.form);
    if (process.platform !== "win32") assert.equal((await stat(path)).mode & 0o777, 0o600);
    const two = await store.change({ ...add, revision: one.form.revision });
    assert.equal(two.form.ratings.length, 2);
    const stale = await store.change({ action: "clear", revision: one.form.revision });
    assert.equal(stale.saved, false);
    assert.deepEqual(stale.form, two.form);
    const remove = { action: "remove", revision: two.form.revision, id: one.form.ratings[0].id } as const;
    const removed = await store.change(remove);
    assert.equal(removed.saved, true);
    assert.deepEqual(removed.form.ratings, [two.form.ratings[0]]);
    assert.equal((await store.change({ ...remove, revision: removed.form.revision })).saved, false);
    const clear = await store.change({ action: "clear", revision: removed.form.revision });
    assert.equal(clear.saved, true);
    assert.deepEqual(clear.form.ratings, []);

    const ratings = Array.from({ length: MAX_RATINGS }, (_, index) => rating({ at: now - index }));
    await writeFile(path, JSON.stringify({ revision: clear.form.revision, ratings }));
    const full = await store.change({ ...add, revision: clear.form.revision });
    assert.equal(full.form.ratings.length, MAX_RATINGS);
    assert.equal(full.form.ratings.at(-1)?.id, ratings.at(-2)?.id);
    clock += WINDOW_MS + 1;
    assert.deepEqual((await store.get()).ratings, []);
    assert.deepEqual(JSON.parse(await readFile(path, "utf8")).ratings, []);

    // Untrusted files are never echoed over RPC or silently overwritten.
    for (const invalid of ["private contents", "x".repeat(512 * 1024 + 1), '{"revision":"empty","ratings":[{}]}']) {
      await writeFile(path, invalid);
      await assert.rejects(store.change(add), { message: "Unable to read task ratings" });
      assert.equal(await readFile(path, "utf8"), invalid);
    }
    await unlink(path);
    if (process.platform !== "win32") {
      const target = join(root, "unrelated.json");
      await writeFile(target, JSON.stringify({ revision: "empty", ratings: [] }));
      await symlink(target, path);
      await assert.rejects(store.change(add), { message: "Unable to read task ratings" });
      await unlink(path);
      const link = join(root, "other-directory");
      await symlink(dir, link, "dir");
      await assert.rejects(createFormStore(link).change(add), { message: "Unable to read task ratings" });
    }
    assert.equal((await store.change(add)).saved, true, "a read failure must not wedge the queue");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

checkSummary();
checkContracts();
checkRateAgent();
void checkStorage().then(() => console.log("form checks passed"));
