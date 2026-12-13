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

test('Two matching palettes with usable foreground contrast', () => {
  const palettes = [];
  load()({ addTheme: item => palettes.push(item) });
  assert.deepEqual(palettes.map(p => p.appearance), ['dark', 'light']);
  assert.deepEqual(palettes.map(p => p.id), ['newton-heath-dark','newton-heath-light']);
  function luminance(hex) {
    return hex.slice(1).match(/../g).map(c => parseInt(c,16)/255)
      .map(x => x <= .04045 ? x/12.92 : ((x+.055)/1.055)**2.4)
      .reduce((a,x,i) => a+x*[.2126,.7152,.0722][i],0);
  }
  for (const {colors} of palettes) {
    assert.ok(Object.values(colors).every(c => /^#[a-f0-9]{6}$/i.test(c)));
    const ab=[colors.foreground,colors.background].map(luminance);
    assert.ok((Math.max(...ab)+.05)/(Math.min(...ab)+.05)>=4.5);
  }
});
