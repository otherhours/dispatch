import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applySession, emptyState, loadState, saveState } from "../server/scan/state";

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
  } finally { await rm(folder,{force:true,recursive:true}); }
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
