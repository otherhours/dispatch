import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('./review.mjs', import.meta.url))

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'review example-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const repo = join(dir, 'work tree')
  mkdirSync(repo)
  const write = (name, data) => writeFileSync(join(repo, name), data)
  const env = {
    PATH: dir + ':' + process.env.PATH, HOME: dir,
    GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.org',
    GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.org',
    GIT_CONFIG_NOSYSTEM: '1',
  }
  const git = (...args) => execFileSync('git', args, { cwd: repo, env, encoding: 'utf8' }).trim()
  function commit() {
    git('add', '-A')
    git('commit', '-qm', 'DO_NOT_COPY_COMMIT')
    return git('rev-parse', 'HEAD')
  }
  git('init', '-qb', 'main')
  write('seed', 'seed\n')
  const base = commit()
  git('switch', '-qc', 'topic')
  const called = join(dir, 'provider-called')
  // All tests resolve codex to this local stub, even if a developer is signed in.
  writeFileSync(join(dir, 'codex'), `#!/bin/sh
[ -z "$REVIEW_PRIVATE" ] || exit 1
printf '%s\\n' "$@" > "$HOME/provider-called"
cat > "$HOME/request"
printf 'hidden diagnostic\\n' >&2
printf 'Fixture review complete.\\n'
`, { mode: 0o700 })
  const shim = join(dir, 'tty.mjs')
  writeFileSync(shim, `Object.defineProperty(process.stdin, 'isTTY', { value: true })
Object.defineProperty(process.stdout, 'isTTY', { value: true })`)
  function run(args = [], answer, baseArgs = ['--base', 'main']) {
    const terminal = answer === undefined ? [] : ['--import', shim]
    const result = spawnSync(process.execPath, [...terminal, cli, '--repo', repo, ...baseArgs, ...args], {
      env: { ...env, REVIEW_PRIVATE: 'synthetic marker' }, cwd: dir, timeout: 15_000, encoding: 'utf8', input: answer ?? '',
    })
    assert.ifError(result.error)
    return result
  }
  return { repo, write, base, git, commit, run, called, dir }
}

test('compares the merge base and preserves path boundaries without exposing contents or names', t => {
  const { base, commit, write, git, run, called } = fixture(t)
  git('switch', '-q', 'main')
  write('base-only.txt', 'irrelevant\n')
  const tip = commit()
  git('switch', '-q', 'topic')
  write('DO_NOT_COPY_FILENAME\n\t\x1b[32m.ts', 'DO_NOT_COPY_SOURCE   \n')
  write('package-lock.json', '{}\n')
  write('.gitlab-ci.yml', '# change\n')
  write('asset.bin', Buffer.from([0, 123, 0]))
  const head = commit()
  const result = run(['--json', '--expect-head', head])
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.deepEqual([report.base, report.mergeBase, report.head], [tip, base, head])
  assert.deepEqual([report.files, report.additions, report.deletions, report.binary], [4, 3, 0, 1])
  assert.deepEqual(report.checks.map(c => c.id), ['whitespace', 'tests', 'dependencies', 'automation', 'binary'])
  assert.ok(report.request.includes(head) && report.request.includes(base))
  assert.doesNotMatch(result.stdout + result.stderr, /DO_NOT_COPY|asset\.bin|\x1b|work tree/)
  assert.equal(existsSync(called), false)
  assert.equal(git('status', '--porcelain'), '')
})

test('empty comparison leaves no request and local edits stay out of the report', t => {
  const { run, write, git } = fixture(t)
  write('seed', 'pending\n')
  git('add', 'seed')
  write('seed', 'local change\n')
  write('new file', 'private\n')
  const result = run(['--json'])
  assert.equal(result.status, 0)
  const report = JSON.parse(result.stdout)
  assert.equal(report.request, null)
  assert.equal(report.files, 0)
  assert.deepEqual(report.checks.map(c => c.id), ['dirty'])
  assert.doesNotMatch(result.stdout, /pending|local change|new file|private/)
})

test('ignores hostile options, ambiguous bases and stale pins without invoking Codex', t => {
  const { repo, run, write, base, commit, called, git } = fixture(t)
  write('feature.ts', 'one\n')
  const head = commit()
  const common = ['--codex', '--expect-head', head]
  for (const baseArgs of [[], ['--base=--help'], ['--base=main..HEAD'], ['--base=main', '--base=main'], ['--base', 'PRIVATE']]) {
    const result = run([], undefined, baseArgs)
    assert.equal(result.status, 1)
    assert.doesNotMatch(result.stderr, /PRIVATE|work tree/)
  }
  for (const args of [['--repo', repo], ['--invalid=PRIVATE'],
    ['--codex'], ['--expect-head', base], ['--expect-head', head.slice(0, 8)], [...common, '--json'], common]) {
    const result = run(args)
    assert.equal(result.status, 1)
    assert.doesNotMatch(result.stderr, /PRIVATE|work tree/)
  }
  git('tag', 'main')
  assert.equal(run().status, 1)
  assert.equal(existsSync(called), false)
})

test('requires a clean checkout, including untracked files, and typed terminal consent', t => {
  const { run, write, commit, called, repo } = fixture(t)
  write('feature.ts', 'one\n')
  const flags = ['--codex', '--expect-head', commit()]
  write('local', 'private\n')
  assert.match(run(flags, 'REVIEW\n').stderr, /untracked/)
  rmSync(join(repo, 'local'))
  const cancelled = run(flags, 'no\n')
  assert.match(cancelled.stdout, /Cancelled/)
  assert.equal(existsSync(called), false)
})

test('confirmed review sends only the displayed request to the read-only CLI with no approval escalations', t => {
  const { run, write, commit, called, dir } = fixture(t)
  write('app.ts', 'one\n')
  write('app.test.ts', 'checks\n')
  const head = commit()
  const report = JSON.parse(run(['--json']).stdout)
  assert.equal(report.checks.length, 0)
  const result = run(['--codex', '--expect-head', head], 'REVIEW\n')
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Fixture review complete/)
  assert.doesNotMatch(result.stdout + result.stderr, /hidden diagnostic/)
  assert.equal(readFileSync(join(dir, 'request'), 'utf8'), report.request)
  assert.deepEqual(readFileSync(called, 'utf8').trim().split('\n'), [
    '--ask-for-approval', 'never', 'exec', '--sandbox', 'read-only', '--ephemeral', '--color', 'never', '-',
  ])
})

test('discards a stale model response if the checkout changes during review', t => {
  const { run, dir, write, commit } = fixture(t)
  write('app.ts', 'one\n')
  const head = commit()
  writeFileSync(join(dir, 'codex'), `#!/bin/sh
cat >/dev/null
touch concurrent-edit
printf 'DO_NOT_SHOW_STALE'
`, { mode: 0o700 })
  const result = run(['--codex', '--expect-head', head], 'REVIEW\n')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /changed while Codex/)
  assert.doesNotMatch(result.stdout, /DO_NOT_SHOW_STALE/)
})

test('accepts an exact base commit and keeps deletion-only test paths out of the coverage hint', t => {
  const { repo, run, write, commit } = fixture(t)
  write('app.test.ts', 'one\n')
  const base = commit()
  rmSync(join(repo, 'app.test.ts'))
  write('app.ts', 'two\n')
  commit()
  const result = run(['--json'], undefined, ['--base', base])
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.deepEqual([report.mergeBase, report.files, report.additions, report.deletions], [base, 2, 1, 1])
  assert.deepEqual(report.checks.map(c => c.id), ['tests'])
})
