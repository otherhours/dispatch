import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'

const packages = ['bots', 'office', 'polish', 'theme', 'tools', 'usage']
const installs = new Map([
  ['bots', [['npm', 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund']]],
  ['polish', [['npm', 'ci', '--omit=dev', '--ignore-scripts']]],
])

function json(file) {
  // JSON.parse errors can include part of a secret. Only log the file name.
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw new Error(`Missing or unreadable JSON in ${file}`)
  }
}

export function checkBuild(folder, manifest) {
  const allowed = installs.get(folder)
  assert(JSON.stringify(manifest.build) === JSON.stringify(allowed), `Review install commands for ${folder}`)
}

export function checkLock(folder, lock) {
  assert(lock.lockfileVersion === 3 && lock.packages?.[''], `Invalid lockfile in ${folder}`)
  const entries = Object.entries(lock.packages).filter(([path]) => path !== '')
  assert(entries.length, `Empty lockfile in ${folder}`)
  for (const [, entry] of entries) {
    assert(!entry.link && typeof entry.resolved === 'string' &&
      /^https:\/\/registry\.npmjs\.org\/(?:@[\w.-]+\/)?[\w.-]+\/-\/[\w.+-]+\.tgz$/.test(entry.resolved),
    `Expected npm registry tarballs in ${folder}`)
    assert(typeof entry.integrity === 'string' && /^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity),
      `Missing SHA-512 integrity in ${folder}`)
  }
  return entries.length
}

function plugins() {
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0')
  const folders = [...packages, 'orchestrator']
  assert.deepEqual(files.filter(f => /^[^/]+\/paseo-plugin\.json$/.test(f)),
    folders.map(f => f + '/paseo-plugin.json').sort(), 'Review the list of published plugins')
  assert.deepEqual(files.filter(f => /(^|\/)(package(-lock)?|npm-shrinkwrap)\.json$/.test(f)),
    packages.flatMap(f => [f + '/package-lock.json', f + '/package.json']), 'Review package inventory')
  assert(!files.some(f => /(^|\/)gl-(.*-report|sbom-.*\.cdx)\.json$/.test(f)), 'Never commit scanner artifacts')
  assert.deepEqual(files.filter(f => /(^|\/)\.npmrc$/.test(f)), ['office/.npmrc'])
  const settings = readFileSync('office/.npmrc', 'utf8').split(/\r?\n/).filter(s => s && !s.startsWith(';'))
  assert(settings.join('\n') === 'fund=false\naudit=false\nlegacy-peer-deps=true', 'Review npm settings')
  for (const folder of folders) checkBuild(folder, json(folder + '/paseo-plugin.json'))
  for (const folder of packages) {
    const count = checkLock(folder, json(folder + '/package-lock.json'))
    console.log(`${folder} passed registry and integrity checks for ${count} lockfile entries`)
  }
}

export function checkReport(type, report) {
  assert(report.scan?.type === type && report.scan.status === 'success' &&
    Array.isArray(report.vulnerabilities), `Invalid or incomplete ${type} scan`)
  const findings = report.vulnerabilities
  for (const item of findings) {
    assert(typeof item?.id === 'string' && item.id.trim() &&
      ['Info', 'Low', 'Medium', 'High', 'Critical', 'Unknown'].includes(item.severity),
    `Invalid ${type} finding`)
  }
  const blocked = findings.filter(item => type === 'secret_detection' ||
    ['High', 'Critical', 'Unknown'].includes(item.severity))
  console.log(`${type} returned ${findings.length} findings, ${blocked.length} blocking`)
  assert(!blocked.length, `Review the restricted ${type} report`)
}

export function checkInventory(folder, sbom) {
  assert(sbom.bomFormat === 'CycloneDX' && Array.isArray(sbom.components) &&
    sbom.components.some(c => c.purl?.startsWith('pkg:npm/')), `Invalid or empty SBOM for ${folder}`)
}

function reports() {
  checkReport('secret_detection', json('gl-secret-detection-report.json'))
  checkReport('sast', json('gl-sast-report.json'))
  if (process.env.FORK_WITHOUT_DS === 'true' && process.env.CI_PROJECT_PATH !== 'otherhours/paseo-plugins') return
  checkReport('dependency_scanning', json('gl-dependency-scanning-report.json'))
  for (const folder of packages) {
    const file = readdirSync(folder).find(name => /^gl-sbom-.*\.cdx\.json$/.test(name))
    assert(file, `No dependency inventory for ${folder}`)
    checkInventory(folder, json(folder + '/' + file))
  }
  console.log('Verified npm inventories for ' + packages.join(', '))
}

if (import.meta.main) {
  switch (process.argv[2]) {
    case 'plugins': plugins(); break
    case 'reports': reports(); break
    default: throw new Error('Expected plugins or reports')
  }
}
