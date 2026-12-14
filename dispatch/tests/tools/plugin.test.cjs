const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { buildSync } = require('esbuild');

function load(composer, ui = {}) {
  const code = buildSync({
    entryPoints: ['client/tools/index.tsx'], bundle: true, write: false, packages: 'external',
    format: 'cjs', jsx: 'automatic',
  }).outputFiles[0].text;
  const mod = {};
  const mocks = {
    '@getpaseo/plugin/client': { useComposer: () => composer },
    '@getpaseo/plugin/client/ui': { Action: 'action', ...ui },
    'react/jsx-runtime': { jsx: (type, props) => props },
    'react': {},
    'react-native': {},
  };
  vm.runInNewContext(code, { module: mod, require: name => { assert.ok(mocks[name]); return mocks[name]; } });
  return mod.exports.default;
}

test('Without Combobox the four original actions still preserve the draft and never send it', async () => {
  let selection;
  const composer={prompt:'', insertText(t){this.prompt+=t;},setPrompt(t){this.prompt=t;},focus(o){selection=o.selection;}};
  const items=[];
  load(composer)({addComposerItem(item) { items.push(item); return () => {}; }});
  assert.deepEqual(items.map(i=>i.id),['second-review','watch-mr','check-ui','handoff-brief']);
  for(const item of items) {
    for (const initial of ['', 'existing text']) {
      composer.prompt=initial;
      await item.Component().onPress();
      const result=composer.prompt;
      assert.ok(result.startsWith(initial) && result.length>initial.length);
      if (item.id==='watch-mr') assert.equal(result.slice(selection.start,selection.end),'<GitLab MR URL>');
      await item.Component().onPress();
      assert.equal(composer.prompt,result);
    }
  }
});

function harness(initial = '') {
  const items = new Map();
  const edits = [];
  let selection;
  // Keep the only allowed side effects visible. Calling a provider, changing
  // attachments, or sending the draft through another API will fail the test.
  const composer = {
    prompt: initial,
    insertText(value) {
      assert.equal(this.prompt, '', 'never insert over an existing selection');
      edits.push('insert');
      this.prompt = value;
    },
    setPrompt(value) {
      assert.ok(value.startsWith(this.prompt + '\n\n'));
      edits.push('append');
      this.prompt = value;
    },
    async focus(options) {
      selection = options.selection;
    },
  };
  const dispose = load(composer, { Combobox: 'combobox' })({
    addComposerItem({ id, Component }) {
      assert.ok(!items.has(id));
      items.set(id, Component);
      return () => items.delete(id);
    },
  });
  const team = items.get('team-drafts')();
  return {
    items, edits, composer, dispose, team,
    press: id => items.get(id)().onPress(),
    pick: id => team.onSelect({ item: { id } }),
    selected: () => composer.prompt.slice(selection.start, selection.end),
    cursor: () => selection.start,
  };
}

test('One searchable team menu, no edits until a known action is chosen, clean unload', async () => {
  const h = harness('keep this private');
  assert.deepEqual([...h.items.keys()], ['second-review', 'watch-mr', 'check-ui', 'handoff-brief', 'team-drafts']);
  assert.equal(h.team.value, null);
  const ids = async query => Array.from(await h.team.search({ query }), item => item.id);
  assert.deepEqual(await ids(''), ['route-task', 'triage-ci', 'rate-result']);
  assert.deepEqual(await ids('  ORCHESTRATOR  quota  '), ['route-task']);
  assert.deepEqual(await ids('gitlab dispatch'), ['triage-ci']);
  assert.deepEqual(await ids('form'), ['rate-result']);
  assert.deepEqual(await ids('keep this private'), []);
  await h.team.onSelect({ item: { id: 'unknown', text: 'should not be inserted' } });
  assert.deepEqual(h.edits, []);
  h.dispose();
  assert.equal(h.items.size, 0);
});

test('Every team draft appends once and keeps the original prompt, even with selected text', async () => {
  for (const id of ['route-task', 'triage-ci', 'rate-result']) {
    for (const initial of ['', ' 🧭 Project\n\nDo not delete this!  ']) {
      const h = harness(initial);
      await h.pick(id);
      const result = h.composer.prompt;
      assert.ok(result.startsWith(initial) && result.length > initial.length);
      await h.pick(id);
      assert.equal(h.composer.prompt, result);
      assert.deepEqual(h.edits, [initial ? 'append' : 'insert']);
      if (id === 'triage-ci') assert.equal(h.selected(), '<GitLab MR URL>');
      else if (id === 'route-task' && !initial) assert.equal(h.selected(), '<Task to plan>');
      else assert.equal(h.cursor(), result.length);
    }
  }
});

const mr = 'https://gitlab.com/group/sub-group/project.one/-/merge_requests/42';

test('A failed focus is reported to Paseo and retrying selects the existing draft', async () => {
  const h = harness(mr);
  const focus = h.composer.focus;
  h.composer.focus = async () => { throw new Error('input unavailable'); };
  await assert.rejects(h.pick('triage-ci'), /input unavailable/);
  h.composer.focus = focus;
  await h.pick('triage-ci');
  assert.equal(h.selected(), mr);
  assert.deepEqual(h.edits, ['append']);
});

test('Watch MR and Triage CI both focus the canonical URL in the appended draft', async () => {
  for (const input of [
    mr,
    `📌 [review](${mr}/diffs?view=parallel#note_1234).`,
    `<${mr}/pipelines> or ${mr}/commits/`,
    `Link: ${mr}#note_1234\n${mr}/.`,
  ]) {
    for (const id of ['watch-mr', 'triage-ci']) {
      const h = harness(input);
      const add = () => id === 'watch-mr' ? h.press(id) : h.pick(id);
      await add();
      await add();
      assert.equal(h.selected(), mr);
      assert.ok(h.cursor() > input.length);
      assert.deepEqual(h.edits, ['append']);
      const generated = h.composer.prompt.slice(input.length);
      assert.ok(!/note_1234|view=parallel|<GitLab MR URL>|\/pipelines|\/commits|\/diffs/.test(generated));
      if (id === 'triage-ci') assert.match(generated, /once, read-only/);
    }
  }
});

test('Ambiguous and noncanonical links leave the editable placeholder selected', async () => {
  for (const input of [
    `${mr} ${mr}1`,
    mr.replace('https:', 'http:'),
    mr.replace('gitlab.com', 'gitlab.com.example.org'),
    mr.replace('gitlab.com', 'name@gitlab.com'),
    mr.replace('group/sub-group', 'group/..'),
    mr.replace('group/sub-group', 'group%2Fsub-group'),
    mr.replace('group/sub-group', ''),
    mr.replace('42', '0'),
    mr.replace('42', '42a'),
    mr + '/extra',
    'https://example.org/?target=' + mr,
  ]) {
    const h = harness(input);
    await h.pick('triage-ci');
    assert.equal(h.selected(), '<GitLab MR URL>', input);
    assert.ok(!h.composer.prompt.slice(input.length).includes('https://'));
  }
});

test('Team routing uses only explicitly pasted evidence and waits for approval', async () => {
  const evidence = '{"evidence":[]}';
  const h = harness('Add filters.\n' + evidence);
  await h.pick('route-task');
  assert.ok(h.composer.prompt.startsWith('Add filters.\n' + evidence + '\n\n'));
  assert.match(h.composer.prompt, /list_profiles and otherhours_route/);
  assert.match(h.composer.prompt, /only if I pasted/);
  assert.match(h.composer.prompt, /explicit approval/);
  assert.match(h.composer.prompt, /If routing is unavailable/);
});

test('Rating requests facts with the same labels as Agent Usage, without saving outcomes', async () => {
  const h = harness();
  await h.pick('rate-result');
  assert.match(h.composer.prompt, /First pass, Reworked or Failed/);
  assert.match(h.composer.prompt, /Do not save a rating/);
  assert.match(h.composer.prompt, /unknown details as unknown/);
});

test('Prepare handoff opens the selected agent panel and unregisters with the plugin', () => {
  const panels = new Map(), commands = new Map(), opened = [];
  const register = group => item => {
    group.set(item.id, item);
    return () => group.delete(item.id);
  };
  const dispose = load({})({
    addComposerItem: register(new Map()),
    addAgentPanel: register(panels),
    addCommandCenterItem: register(commands),
  });
  assert.equal(commands.size, 1);
  const command = commands.get('prepare-handoff');
  assert.equal(command.context, 'agent');
  assert.equal(typeof panels.get('handoff').Component, 'function');
  command.onSelect({ openPanel: id => opened.push(id) });
  assert.deepEqual(opened, ['handoff']);
  dispose();
  assert.equal(commands.size + panels.size, 0);
});
