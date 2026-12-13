import assert from 'node:assert/strict'
import test from 'node:test'
import { checkBuild, checkInventory, checkLock, checkReport } from './security.mjs'

test('only the two reviewed production installs can execute at plugin install time', () => {
  checkBuild('theme', {})
  checkBuild('polish', { build: [['npm', 'ci', '--omit=dev', '--ignore-scripts']] })
  assert.throws(() => checkBuild('polish', { build: [['npm', 'ci', '--omit=dev']] }))
  assert.throws(() => checkBuild('theme', { build: [['npm', 'test']] }))
  assert.throws(() => checkBuild('bots', { build: [['npm', 'ci'], ['npm', 'test']] }))
})

test('registry and integrity checks cover nested lockfile entries', () => {
  const entry = {
    resolved: 'https://registry.npmjs.org/@example/component/-/component-1.0.0.tgz',
    integrity: 'sha512-' + Buffer.alloc(64).toString('base64'),
  }
  const check = patch => checkLock('demo', {
    lockfileVersion: 3,
    packages: { '': {}, 'node_modules/a': entry, 'node_modules/a/node_modules/b': { ...entry, ...patch } },
  })
  assert.equal(check({}), 2)
  for (const resolved of ['file:demo', 'git+ssh://example.org/repo', 'https://registry.npmjs.org.example.org/a/-/a.tgz']) {
    assert.throws(() => check({ resolved }))
  }
  assert.throws(() => check({ link: true }))
  assert.throws(() => check({ integrity: 'sha512-truncated' }))
  assert.throws(() => check({ integrity: undefined }))
})

function report(type, severity) {
  return { scan: { type, status: 'success' }, vulnerabilities: severity ? [{ id: 'fixture', severity }] : [] }
}

test('fail closed on incomplete scans and invalid findings', () => {
  const valid = report('sast')
  assert.throws(() => checkReport('sast', { ...valid, scan: { type: 'sast', status: 'failure' } }))
  assert.throws(() => checkReport('sast', { scan: valid.scan }))
  assert.throws(() => checkReport('sast', report('secret_detection')))
  assert.throws(() => checkReport('sast', report('sast', 'unexpected')))
})

test('block all secrets and high, critical or unclassified findings', () => {
  checkReport('secret_detection', report('secret_detection'))
  assert.throws(() => checkReport('secret_detection', report('secret_detection', 'Low')))
  for (const type of ['sast', 'dependency_scanning']) {
    checkReport(type, report(type, 'Medium'))
    for (const level of ['High', 'Critical', 'Unknown']) {
      assert.throws(() => checkReport(type, report(type, level)))
    }
  }
})

test('require an npm inventory for each package', () => {
  const sbom = { bomFormat: 'CycloneDX', components: [{ purl: 'pkg:npm/example@1.0.0' }] }
  checkInventory('demo', sbom)
  assert.throws(() => checkInventory('demo', { ...sbom, components: [] }))
  assert.throws(() => checkInventory('demo', { ...sbom, bomFormat: 'unknown' }))
})
