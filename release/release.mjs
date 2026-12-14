import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getLogger, resolveConfig } from '@semantic-release/core'
import semver from 'semver'

const root = resolve(import.meta.dirname, '..')
const project = 'otherhours/paseo-plugins'
// Last main revision before per-plugin tags. Its three package versions are the starting points.
const initial = 'acb70dac2b4543b5c17c70aad19e2903f9463a30'
const folders = ['dispatch', 'polish', 'theme']
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trimEnd()
const read = file => JSON.parse(readFileSync(resolve(root, file), 'utf8'))
const save = (file, data) => writeFileSync(resolve(root, file), JSON.stringify(data, null, 2) + '\n')

export const pattern = /^(feat|fix|perf|docs|test|ci|build|chore|style|refactor|revert)(\([a-z0-9._-]+\))?!?: \S.*$/
export function title(value) {
  const message = value.replace(/^(Draft: |WIP: )/i, '')
  assert.ok(pattern.test(message) && !/\[(?:skip[ -]+(?:ci|release)|(?:ci|release)[ -]+skip)\]/i.test(message),
    'Use a Conventional Commit title such as feat(dispatch): add inbox filters')
  return message
}

const context = {
  cwd: import.meta.dirname, env: {}, stdout: process.stdout, stderr: process.stderr,
  logger: getLogger({ stdout: process.stdout, stderr: process.stderr }),
}
const { options, plugins } = await resolveConfig(context, {
  repositoryUrl: 'https://gitlab.com/' + project,
  plugins: [
    ['@semantic-release/commit-analyzer', { preset: 'conventionalcommits' }],
    ['@semantic-release/release-notes-generator', { preset: 'conventionalcommits' }],
  ],
}, { buildPlugins: true, baseConfig: {} })

export async function analyze(commits) {
  return plugins.analyzeCommits({ ...context, options, commits })
}

export async function notes({ commits, lastRelease, nextRelease }) {
  return plugins.generateNotes({ ...context, options, commits, lastRelease, nextRelease })
}

function paths(folder) {
  return ['client', 'server', 'shared', 'index.client.tsx', 'index.server.ts',
    'paseo-plugin.json', 'package.json', 'package-lock.json'].map(name => folder + '/' + name)
}

function previous(folder, ref) {
  const prefix = folder + '-v'
  const versions = git('tag', '--merged', ref, '--list', prefix + '*').split('\n')
    .map(tag => tag.slice(prefix.length)).filter(v => semver.valid(v) === v && !semver.prerelease(v))
  const latest = versions.sort(semver.rcompare)[0]
  const gitTag = latest && prefix + latest
  const gitHead = git('rev-parse', (gitTag || initial) + '^{commit}')
  const { version } = JSON.parse(git('show', gitHead + ':' + folder + '/package.json'))
  if (gitTag) assert.equal(version, latest, 'Tag does not match package version')
  return { gitHead, gitTag, version }
}

// Analyze only squashed main commits affecting this plugin. For a proposed MR,
// replace all intermediate commits with one synthetic commit bearing its title.
export async function plan(folder, ref, proposal) {
  const lastRelease = previous(folder, ref)
  const files = paths(folder)
  const history = git('log', '--first-parent', '--format=%H%x00%s', lastRelease.gitHead + '..' + ref, '--', ...files)
  const commits = history ? history.split('\n').map(line => {
    const [hash, message] = line.split('\0')
    return { hash, message: title(message) }
  }) : []
  if (proposal && (git('diff', '--no-renames', '--name-only', ref, '--', ...files) ||
    git('ls-files', '--others', '--exclude-standard', '--', ...files))) {
    assert.ok(await analyze([{ message: proposal }]), 'Runtime changes require feat, fix, perf or a breaking change (!)')
    commits.unshift({ message: proposal })
  }
  const type = commits.length && await analyze(commits)
  assert.ok(!commits.length || type, 'No release type for ' + folder)
  const version = type ? semver.inc(lastRelease.version, type) : lastRelease.version
  return { folder, lastRelease, commits, nextRelease: { version, gitTag: folder + '-v' + version } }
}

function metadata({ folder, commits, lastRelease, nextRelease: { version } }, prepare) {
  const manifest = folder + '/package.json'
  const lockfile = folder + '/package-lock.json'
  const pkg = read(manifest)
  const lock = read(lockfile)
  if (prepare && commits[0] && !commits[0].hash && pkg.version !== version) {
    if (folder === 'dispatch') {
      const path = resolve(root, folder, 'CHANGELOG.md')
      const change = '## ' + version + '\n\n' + commits.map(c => '- ' + c.message).join('\n') + '\n\n'
      const log = readFileSync(path, 'utf8')
      const start = log.search(/^## /m)
      const previous = log.indexOf('## ' + lastRelease.version + '\n')
      assert.ok(start >= 0 && previous >= start, 'Expected the last published Dispatch entry')
      writeFileSync(path, log.slice(0, start) + change + log.slice(previous))
    }
    pkg.version = lock.version = lock.packages[''].version = version
    save(manifest, pkg)
    save(lockfile, lock)
  }
  if (folder === 'dispatch') {
    // Paseo forbids importing package.json from the client bundle.
    const file = resolve(root, folder, 'shared/version.ts')
    const source = '// Generated by release/release.mjs from dispatch/package.json.\n' +
      'export const dispatchVersion = ' + JSON.stringify(version) + ';\n'
    if (prepare) writeFileSync(file, source)
    assert.equal(readFileSync(file, 'utf8'), source, 'Run prepare-release to sync the Dispatch client version')
    const log = readFileSync(resolve(root, folder, 'CHANGELOG.md'), 'utf8')
    assert.equal(log.match(/^## (.+)$/m)?.[1], version, 'Dispatch changelog must start with ' + version)
  }
  for (const entry of [pkg, lock, lock.packages['']]) {
    assert.equal(entry.version, version, folder + ' requires ' + version + '. Run npm run prepare-release with the MR title.')
  }
}

export async function publish(releases, env, request = fetch) {
  assert.ok(env.CI_PROJECT_PATH === project && env.CI_COMMIT_REF_PROTECTED === 'true' &&
    env.CI_PIPELINE_SOURCE === 'push' && env.CI_COMMIT_BRANCH === 'main' &&
    env.CI_DEFAULT_BRANCH === 'main' && env.CI_JOB_TOKEN && env.CI_COMMIT_SHA === git('rev-parse', 'HEAD'),
  'Publishing requires the protected main push pipeline')
  for (const release of releases) {
    if (!release.commits.length) continue
    const tag = release.nextRelease.gitTag
    const response = await request('https://gitlab.com/api/v4/projects/90260898/releases', {
      method: 'POST', redirect: 'error',
      headers: { 'JOB-TOKEN': env.CI_JOB_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: tag, tag_name: tag, ref: env.CI_COMMIT_SHA, description: await notes(release) }),
    })
    assert.ok(response.ok, 'GitLab release failed for ' + tag + ' (HTTP ' + response.status + ')')
    assert.equal((await response.json()).commit.id, env.CI_COMMIT_SHA)
    console.log('Published ' + tag)
  }
}

if (import.meta.main) {
  const [mode, input] = process.argv.slice(2)
  assert.ok(['prepare', 'check', 'publish'].includes(mode))
  if (mode === 'prepare') {
    const branch = git('branch', '--show-current')
    assert.ok(branch && !['main', 'master'].includes(branch), 'Prepare releases on a feature branch')
  }
  const proposal = mode === 'publish' ? undefined : title(input || process.env.CI_MERGE_REQUEST_TITLE || '')
  const ref = proposal ? git('merge-base', process.env.RELEASE_TARGET || 'origin/main', 'HEAD') : 'HEAD'
  const releases = await Promise.all(folders.map(folder => plan(folder, ref, proposal)))
  for (const release of releases) {
    metadata(release, mode === 'prepare')
    if (release.commits.length) console.log('Planned ' + release.nextRelease.gitTag)
  }
  if (mode === 'publish') await publish(releases, process.env)
}
