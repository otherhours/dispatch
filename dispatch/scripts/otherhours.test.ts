import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUsageService } from "../server/usage/service";
import { setServerLocale } from "../server/usage/i18n";
import { testHost } from "../server/usage/remote/ssh";
import { applySession, bucketKey, emptyState, loadState, pluginDataDir, saveState } from "../server/usage/scan/state";

async function checkFormSources(root: string) {
  const previous = process.env.PASEO_HOME;
  process.env.PASEO_HOME = root;
  try {
    const state = emptyState();
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const hour = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}`;
    const key = (model: string) => bucketKey(hour, "codex", model, "fixture");
    const local = { r: 1, i: 10, o: 5, cr: 0, cw: 0, rz: 0, cost: 0.25, credits: 0 };
    state.buckets[key("shared")] = local;
    state.meta.lastScanAt = now.getTime();
    state.hosts.local = {
      target: "fixture.invalid", lastPullAt: null, lastAttemptAt: now.getTime(),
      lastError: "SYNTHETIC_PREVIOUS_COMMAND", node: null, generatedAt: null,
      buckets: { [key("shared")]: local, [key("remote-only")]: local }, sessions: {}, recent: {},
    };
    const dir = pluginDataDir();
    await saveState(dir, state);
    await writeFile(join(dir, "hosts.json"), JSON.stringify([{ name: "local", target: "fixture.invalid", enabled: true }]));
    const service = createUsageService();
    service.stop(); // Only exercise the saved snapshot. No scanning or network calls.
    const all = await service.report("30d");
    assert.equal(all.totals.requests, 3);
    assert.equal(all.origins[1].status, "error");
    assert.ok(!JSON.stringify(all).includes("SYNTHETIC_PREVIOUS_COMMAND"));
    const form = await service.report("30d", { localOnly: true });
    assert.equal(form.origins.length, 1);
    assert.deepEqual(form.models.map(m => [m.model, m.totalTokens, m.costUsd]), [["shared", 15, 0.25]]);
  } finally {
    if (previous === undefined) delete process.env.PASEO_HOME;
    else process.env.PASEO_HOME = previous;
  }
}

async function checkHelperPrivacy(folder: string) {
  if (process.platform === "win32") return;
  const previous = process.env.PATH;
  // This standalone test uses a fixture executable as its only SSH client.
  await writeFile(join(folder, "ssh"), [
    "#!/bin/sh",
    "echo SYNTHETIC_STDERR >&2",
    'if [ "$AGENT_USAGE_SSH_PASSWORD" != fixture-response ]; then exit 1; fi',
    "echo SYNTHETIC_BANNER",
    "echo v22.0.0",
    "echo found /SYNTHETIC_USER/.codex/sessions",
  ].join("\n"), { mode: 0o700 });
  process.env.PATH = folder;
  try {
    setServerLocale("en");
    const host = { name: "fixture", target: "fixture.invalid", enabled: true };
    const failed = await testHost({ ...host, passwordCommand: "echo SYNTHETIC_HELPER >&2; exit 1" }, folder);
    assert.equal(failed.ok, false);
    assert.match(failed.detail, /locally on the daemon host/);
    const crashed = await testHost(host, folder);
    assert.equal(crashed.ok, false);
    const passed = await testHost({ ...host, passwordCommand: "echo fixture-response" }, folder);
    assert.deepEqual(passed, { ok: true, detail: "v22.0.0\n.codex/sessions" });
    assert.ok(!JSON.stringify([failed, crashed, passed]).includes("SYNTHETIC"));
  } finally {
    if (previous === undefined) delete process.env.PATH;
    else process.env.PATH = previous;
  }
}

async function verify() {
  const folder = await mkdtemp(join(tmpdir(), "private-labels-"));
  try {
    const state = emptyState();
    const secret = "SYNTHETIC_PRIVATE_TITLE";
    applySession(state.sessions, "codex", "a", { t: Date.now(), r: 1, i: 3, o: 5, cr: 0, cw: 0, rz: 0, cost: 0, credits: 0, title: secret });
    assert.equal(JSON.stringify(state).includes(secret), false);
    const session = Object.values(state.sessions)[0];
    session.title = secret;
    state.files.x = { offset: 0, size: 0, mtimeMs: 0, sessions: state.sessions };
    const file = join(folder, "state.json");
    await writeFile(file, JSON.stringify(state));
    const restored = await loadState(folder);
    assert.ok(!JSON.stringify(restored).includes(secret));
    assert.equal(Object.values(restored.sessions)[0].i, 3);
    await saveState(folder, state);
    assert.ok(!(await readFile(file,"utf8")).includes(secret));
    await checkFormSources(folder);
    await checkHelperPrivacy(folder);
  } finally { await rm(folder,{force:true,recursive:true}); }
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
