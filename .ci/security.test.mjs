import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { checkBuild, checkInventory, checkLock, checkReport, fingerprint } from './security.mjs'

test('only the two reviewed production installs can execute at plugin install time', () => {
  checkBuild('theme', {})
  checkBuild('dispatch', { build: [['npm', 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund']] })
  checkBuild('polish', { build: [['npm', 'ci', '--omit=dev', '--ignore-scripts']] })
  assert.throws(() => checkBuild('polish', { build: [['npm', 'ci', '--omit=dev']] }))
  assert.throws(() => checkBuild('theme', { build: [['npm', 'test']] }))
  assert.throws(() => checkBuild('dispatch', { build: [['npm', 'ci'], ['npm', 'test']] }))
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
  assert.throws(() => checkReport('sast', report('sast', '__proto__')))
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

test('matching an existing finding cannot hide a change in severity, version or plugin', () => {
  const type = 'dependency_scanning'
  const scan = report(type, 'High')
  const item = scan.vulnerabilities[0]
  item.location = { file: 'a/package-lock.json', dependency: { package: { name: 'demo' }, version: '1' } }
  const existing = [fingerprint(type, item)]
  checkReport(type, scan, existing)
  item.location.dependency.version = '2'
  assert.throws(() => checkReport(type, scan, existing), /Review the restricted/)
  item.location.dependency.version = '1'
  item.location.file = 'b/package-lock.json'
  assert.throws(() => checkReport(type, scan, existing), /Review the restricted/)
  item.severity = 'Critical'
  assert.throws(() => checkReport(type, scan, [fingerprint(type, item)]), /Review the restricted/)
  assert.throws(() => checkReport(type, report(type), existing), /Remove resolved/)
})

test('the full gate requires every inventory and ignores the baseline on tags', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'paseo-gate-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const write = (file, data) => writeFileSync(join(cwd, file), JSON.stringify(data))
  const run = (tag = '', publish = '') => spawnSync(process.execPath, [join(import.meta.dirname, 'security.mjs'), 'reports'], {
    cwd, encoding: 'utf8', env: { CI_PROJECT_PATH: 'otherhours/paseo-plugins', CI_COMMIT_TAG: tag, PLUGIN_RELEASE: publish },
  })
  mkdirSync(join(cwd, '.ci'))
  const type = 'dependency_scanning'
  const scan = report(type, 'High')
  write('.ci/security-baseline.json', { [type]: [fingerprint(type, scan.vulnerabilities[0])] })
  write('gl-secret-detection-report.json', report('secret_detection'))
  write('gl-sast-report.json', report('sast'))
  write('gl-dependency-scanning-report.json', scan)
  assert.match(run().stderr, /Missing or unreadable JSON in sca-artifacts/)
  for (const folder of ['client-tests', 'dispatch', 'polish', 'release', 'theme']) {
    const path = join('sca-artifacts', folder)
    mkdirSync(join(cwd, path), { recursive: true })
    write(join(path, 'gl-sbom-npm-npm.cdx.json'), {
      bomFormat: 'CycloneDX', components: [{ purl: 'pkg:npm/example@1' }],
    })
  }
  assert.equal(run().status, 0)
  assert.match(run('v1').stderr, /Review the restricted dependency_scanning report/)
  assert.match(run('', 'true').stderr, /Review the restricted dependency_scanning report/)
  const medium = report(type, 'Medium')
  medium.vulnerabilities[0].description = 'PRIVATE_REPORT_DETAIL'
  write('gl-dependency-scanning-report.json', medium)
  const release = run('v1')
  assert.equal(release.status, 0)
  assert.match(release.stdout, /Critical 0, High 0, Medium 1, Low 0, Info 0, Unknown 0/)
  assert.doesNotMatch(release.stdout + release.stderr, /PRIVATE_REPORT_DETAIL/)
  write('gl-dependency-scanning-report.json', report(type))
  assert.equal(run('v1').status, 0)
  write('gl-secret-detection-report.json', report('secret_detection', 'Low'))
  assert.match(run('v1').stderr, /Review the restricted secret_detection report/)
})
