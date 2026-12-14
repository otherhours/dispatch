import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { copyReview } from './lib/command.mjs'

const script = name => fileURLToPath(new URL(`paseo-${name}.sh`, import.meta.url))

function setup(t) {
  const home = mkdtempSync(join(tmpdir(), 'Paseo Raycast '))
  const bin = join(home, '.local/bin')
  const config = join(home, '.config/paseo-raycast/projects.json')
  const repo = join(home, 'My repo $(exit 7)')
  mkdirSync(bin, { recursive: true })
  symlinkSync(process.execPath, join(bin, 'node'))
  mkdirSync(dirname(config), { recursive: true })
  mkdirSync(repo)
  const originalHome = process.env.HOME
  process.env.HOME = home
  t.after(() => {
    if (originalHome) process.env.HOME = originalHome
    else delete process.env.HOME
    rmSync(home, { recursive: true, force: true })
  })
  const save = data => writeFileSync(config, JSON.stringify(data), { mode: 0o600 })
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
    cwd: repo, encoding: 'utf8',
    env: { HOME: home, PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
  }).trim()
  function launch(command, ...args) {
    const result = spawnSync(script(command), args, {
      cwd: home, encoding: 'utf8', timeout: 10000,
      env: {
        HOME: home, PATH: '/usr/bin:/bin', NODE_OPTIONS: '--invalid-test-option',
        PASEO_HOST: 'remote', PASEO_HOME: '/elsewhere', PASEO_AGENT_ID: 'inherited',
      },
    })
    assert.ifError(result.error)
    assert.equal(result.stderr, '')
    assert.doesNotMatch(result.stdout, /PRIVATE|remote|elsewhere|inherited/)
    return { status: result.status, message: result.stdout.trim() }
  }
  return { home, bin, config, repo, save, git, launch }
}

test('the two Raycast entry points are executable and declare compact commands', () => {
  for (const name of ['review', 'attention']) {
    const file = script(name)
    assert.ok(statSync(file).mode & 0o111)
    const text = readFileSync(file, 'utf8')
    assert.match(text, /^# @raycast.schemaVersion 1$/m)
    assert.match(text, /^# @raycast.title .+$/m)
    assert.match(text, /^# @raycast.mode compact$/m)
    const fields = Array.from(text.matchAll(/^# @raycast.argument\d+ (.+)$/gm), match => JSON.parse(match[1]).type)
    assert.deepEqual(fields, name === 'review' ? ['text'] : [])
    execFileSync('/bin/bash', ['-n', file])
  }
})

test('review accepts one allowlisted alias, never a path, flag or shell expression', t => {
  const { launch, repo, save } = setup(t)
  assert.match(launch('review', 'demo').message, /projects.json/)
  save([{ alias: 'demo', repo }])
  for (const args of [[], ['demo', '--codex'], ['unknown'], [repo], ['--help'], ['demo\n'], ['a'.repeat(41)], ['$(echo PRIVATE)']]) {
    assert.equal(launch('review', ...args).status, 1)
  }
})

test('invalid or ambiguous configuration fails before copying', t => {
  const { save, config, repo } = setup(t)
  const project = { alias: 'demo', repo }
  for (const data of [
    [project, project], [{ ...project, base: '--codex' }], [{ ...project, repo: '../demo' }],
    [{ ...project, repo: '~/../demo' }], [{ ...project, extra: true }], 'x'.repeat(8193),
  ]) {
    save(data)
    assert.throws(() => copyReview('demo', assert.fail), /projects.json/)
  }
  save([project])
  chmodSync(config, 0o666)
  assert.throws(() => copyReview('demo', assert.fail), /permissions/)
  rmSync(config)
  symlinkSync('/dev/null', config)
  assert.throws(() => copyReview('demo', assert.fail), /projects.json/)
})

test('real review helper preserves clipboard on missing refs and empty diffs, then copies a pinned draft', t => {
  const { save, launch, git, repo } = setup(t)
  save([{ alias: 'demo', repo: '~/My repo $(exit 7)' }])
  git('init', '--quiet', '-b', 'main')
  git('commit', '--allow-empty', '-m', 'start')
  assert.throws(() => copyReview('demo', assert.fail), /local base/)
  git('update-ref', 'refs/remotes/origin/main', 'HEAD')
  assert.deepEqual(launch('review', 'demo'), { status: 0, message: 'No committed changes. Clipboard unchanged.' })
  git('checkout', '--quiet', '-b', 'feature')
  writeFileSync(join(repo, 'PRIVATE.js'), 'PRIVATE\n')
  git('add', '--', 'PRIVATE.js')
  git('commit', '-m', 'PRIVATE')
  const before = git('rev-parse', 'HEAD')
  writeFileSync(join(repo, 'untracked'), 'PRIVATE')
  const copied = []
  const result = copyReview('demo', text => copied.push(text))
  assert.match(result, /1 path\. Local edits excluded/)
  assert.equal(copied.length, 1)
  assert.ok(copied[0].includes(before))
  assert.doesNotMatch(result + copied[0], /PRIVATE|My repo/)
  save([{ alias: 'demo', repo, base: 'main' }])
  copyReview('demo', text => assert.equal(text, copied[0]))
  assert.equal(git('rev-parse', 'HEAD'), before)
  assert.equal(git('status', '--porcelain'), '?? untracked')
})

// The only Paseo process reachable in these fixtures is a local stand-in.
// No native clipboard, daemon, network or credentials are required.
function mockPaseo(t) {
  const { home, bin, launch } = setup(t)
  const cli = join(bin, 'paseo')
  writeFileSync(cli, `#!/bin/bash
set -e
[[ -z "$PASEO_HOST$PASEO_HOME$PASEO_AGENT_ID" ]] 2>/dev/null || exit 1
[[ "$#" == 5 && "$3" == --host && "$4" == 127.0.0.1:6767 && "$5" == --json ]] || exit 1
echo PRIVATE >&2
case "$1 $2" in
  'ls --global') cat "$HOME/agents" ;;
  'permit ls') cat "$HOME/permissions" ;;
  *) exit 1 ;;
esac
`, { mode: 0o700 })
  return (agents, permissions) => {
    writeFileSync(join(home, 'agents'), JSON.stringify(agents))
    writeFileSync(join(home, 'permissions'), JSON.stringify(permissions))
    return launch('attention')
  }
}

test('attention reads only local counts and excludes archived, background and closed sessions', t => {
  const attention = mockPaseo(t)
  const agents = [
    { id: 'a', status: 'running', name: 'PRIVATE', cwd: '/PRIVATE' },
    { id: 'b', status: 'error' }, { id: 'c', status: 'idle' }, { id: 'd', status: 'initializing' },
    { id: 'e', status: 'error', background: true }, { id: 'f', status: 'running', archivedAt: 'date' },
    { id: 'g', status: 'closed' },
  ]
  const permissions = ['a', 'a', 'e', 'f', 'g'].map((agentId, i) => ({ id: String(i), agentId, description: 'PRIVATE' }))
  assert.deepEqual(attention(agents, permissions), {
    status: 0, message: 'Permissions 2 · Errors 1 · Running 1 · Idle 1 · Starting 1',
  })
  assert.match(attention([], []).message, /No active/)
  assert.match(attention(agents, { error: 'PRIVATE' }).message, /Permissions unknown/)
  assert.match(attention(agents, [{}]).message, /Permissions unknown/)
  assert.equal(attention([{ id: 'a', status: 'PRIVATE' }], []).status, 1)
  assert.equal(attention({ error: 'PRIVATE' }, []).status, 1)
  assert.equal(attention([{ id: 'a', status: 'running', name: 'x'.repeat(1100000) }], []).status, 1)
})
