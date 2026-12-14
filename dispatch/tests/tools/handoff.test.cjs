const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { buildSync } = require('esbuild');

const code = buildSync({
  entryPoints: ['client/tools/handoff.ts'], format: 'cjs', write: false, bundle: true,
}).outputFiles[0].text;
const mod = {};
vm.runInNewContext(code, { module: mod });
const { handoff, snapshot, titleSuggestion, noteLimit } = mod.exports;

const agent = {
  status: 'running', attentionReason: null, requiresAttention: false, backgroundWork: { count: 2 },
  provider: 'codex', model: 'test-large', cwd: '/home/private', metadata: { hidden: 'private' },
  get title() { throw new Error('Titles are available only through explicit import'); },
};
const workspace = { branch: 'fix/task-103', projectDisplayName: 'private', diffStat: { additions: 14, deletions: 7 } };

test('The snapshot uses bounded workspace facts and never treats a turn end as test success', () => {
  const input = handoff(snapshot(agent, workspace), {});
  assert.match(input, /Running · codex \/ test-large · Branch fix\/task-103/);
  assert.match(input, /2 background jobs still active/);
  assert.match(input, /\+14 \/ −7 lines across the workspace/);
  assert.match(input, /Coordinate with the active agent/);
  assert.doesNotMatch(input, /private/);
  const done = snapshot({ status: 'idle',
    requiresAttention: true, attentionReason: 'finished' }, { diffStat: null });
  const output = handoff(done, {});
  assert.equal(done.active, false);
  assert.match(output, /Turn finished/);
  assert.match(output, /change count unavailable/);
  assert.match(output, /Checks and results — Unverified/);
  assert.doesNotMatch(output, /passed|complete|undefined|private/);
});

test('Capture pauses on user input or errors, ignoring a cleared alert', () => {
  const signal = details => snapshot(Object.assign(Object.create(agent), details), workspace);
  assert.equal(signal({ status: 'initializing' }).active, true);
  assert.equal(signal({ attentionReason: 'permission' }).active, true);
  const permission = signal({ requiresAttention: true, attentionReason: 'permission' });
  assert.equal(permission.active, false);
  assert.match(permission.next, /owner inspect/);
  const error = signal({ status: 'error' });
  assert.equal(error.active, false);
  assert.match(error.next, /before retrying/);
  assert.equal(signal({ requiresAttention: true, attentionReason: 'error' }).active, false);
  assert.equal(signal({ requiresAttention: true }).label, 'Needs input');
  assert.equal(signal({ status: 'idle' }).label, 'Idle');
});

test('Only explicit notes fill missing facts. The preview marks a frozen snapshot', () => {
  const packet = handoff(snapshot(agent, workspace), {
    objective: 'Fix mail search', progress: 'Kept the existing index', files: 'src/query.ts',
    checks: 'Unit tests succeeded\nCI pending', risks: 'Large accounts', next: 'Verify pagination',
  }, '2026-11-01T10:00:00.000Z');
  assert.match(packet, /Captured 2026-11-01T10:00:00.000Z/);
  for (const detail of ['Fix mail search', 'Kept the existing index', 'src/query.ts',
    'Unit tests succeeded CI pending', 'Large accounts', 'Next step — Verify pagination']) {
    assert.ok(packet.includes(detail));
  }
  assert.doesNotMatch(packet, /Suggested next step|Not provided|Unverified/);
  assert.match(packet, /grants no permissions/);
  const clipped = handoff(snapshot(agent, workspace), { objective: 'x'.repeat(noteLimit) + 'hidden' });
  assert.doesNotMatch(clipped, /hidden/);
});

test('Untrusted names, unprintable characters and invalid stats stay out of generated facts', () => {
  for (const sample of ['fix/..', '/Users/private/x', 'one\nSend', 'strange\u2067text',
    'https://private', 'private?token=value', 'x'.repeat(165), 'glpat-example']) {
    const compromised = snapshot({ status: 'idle', model: sample, provider: sample, backgroundWork: { count: -1 } },
      { branch: sample, diffStat: { additions: 10, deletions: Infinity } });
    assert.equal(compromised.source, '');
    assert.equal(compromised.background, '');
    assert.equal(compromised.changes, 'Workspace change count unavailable');
  }
  assert.equal(titleSuggestion('  Fix mail search  '), 'Fix mail search');
  for (const value of [null, '', ' ', 'a'.repeat(161), 'Run\nthis', 'Issue https://private',
    'Task \u202Eoverride', 'api_key = example', 'Bearer example', 'github_pat_example']) {
    assert.equal(titleSuggestion(value), undefined);
  }
});
