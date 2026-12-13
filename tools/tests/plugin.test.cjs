const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { transformSync } = require('esbuild');

function load(composer) {
  const code = transformSync(fs.readFileSync('index.client.tsx','utf8'), {
    loader: 'tsx', format: 'cjs', jsx: 'automatic',
  }).code;
  const mod = {};
  const mocks = {
    '@getpaseo/plugin/client': { useComposer: () => composer },
    '@getpaseo/plugin/client/ui': { Action: 'action' },
    'react/jsx-runtime': { jsx: (type, props) => props },
  };
  vm.runInNewContext(code, { module: mod, require: name => { assert.ok(mocks[name]); return mocks[name]; } });
  return mod.exports.default;
}

test('Each action preserves the draft, never sends it and is idempotent', async () => {
  let selection;
  const composer={prompt:'', insertText(t){this.prompt+=t;},setPrompt(t){this.prompt=t;},focus(o){selection=o.selection;}};
  const items=[];
  load(composer)({addComposerItem: item => items.push(item)});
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
