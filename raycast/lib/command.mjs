import { spawnSync } from 'node:child_process'
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const review = fileURLToPath(new URL('../../review/review.mjs', import.meta.url))
const validAlias = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/.test(value)
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 256

// Only static messages cross the boundary into Raycast. CLI output can include
// agent names, pending command arguments, private paths and diagnostic text.
class CommandError extends Error {}
function check(ok, message) {
  if (!ok) throw new CommandError(message)
}

function readProjects(home) {
  const path = join(home, '.config/paseo-raycast/projects.json')
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  const invalid = 'Check projects.json permissions and size.'
  try {
    const stat = fstatSync(fd)
    check(stat.isFile() && stat.uid === process.getuid() && !(stat.mode & 0o022) && stat.size <= 8192, invalid)
    const bytes = Buffer.alloc(stat.size + 1)
    check(readSync(fd, bytes) === stat.size, invalid)
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, stat.size)))
  } finally {
    closeSync(fd)
  }
}

function projectFor(alias, home) {
  check(validAlias(alias), 'Enter a project alias from projects.json.')
  let projects
  try {
    projects = readProjects(home)
  } catch (error) {
    if (error instanceof CommandError) throw error
    throw new CommandError('Check ~/.config/paseo-raycast/projects.json.')
  }
  const invalid = 'Check aliases, paths and base refs in projects.json.'
  check(Array.isArray(projects) && projects.length <= 32, invalid)
  const byAlias = new Map()
  for (const project of projects) {
    check(validAlias(project?.alias) && !byAlias.has(project.alias) &&
      Object.keys(project).every(key => ['alias', 'repo', 'base'].includes(key)), invalid)
    const { repo, base = 'origin/main' } = project
    check(typeof repo === 'string' && repo.length <= 1024 && !/[\p{Cc}\p{Cf}]/u.test(repo) &&
      (isAbsolute(repo) || repo.startsWith('~/')) && !repo.split('/').includes('..'), invalid)
    check(typeof base === 'string' && /^[a-zA-Z0-9_][a-zA-Z0-9_./-]{0,254}$/.test(base) && !base.includes('..'), invalid)
    byAlias.set(project.alias, { repo: repo.startsWith('~/') ? join(home, repo.slice(2)) : repo, base })
  }
  check(byAlias.has(alias), 'Unknown project. Check the alias in projects.json.')
  return byAlias.get(alias)
}

function readJSON(program, args, timeout, message) {
  const result = spawnSync(program, args, {
    timeout, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024, encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { HOME: process.env.HOME, PATH: process.env.PATH, LANG: 'en_US.UTF-8' },
  })
  check(!result.error && result.status === 0, message)
  try {
    return JSON.parse(result.stdout)
  } catch {
    throw new CommandError(message)
  }
}

function copyToClipboard(input) {
  const result = spawnSync('/usr/bin/pbcopy', [], {
    input, stdio: ['pipe', 'ignore', 'ignore'], timeout: 3000, killSignal: 'SIGKILL',
  })
  check(!result.error && result.status === 0, 'Could not copy the draft. Check the macOS clipboard.')
}

export function copyReview(alias, copy = copyToClipboard) {
  const { repo, base } = projectFor(alias, process.env.HOME)
  const failure = 'Review unavailable. Check the worktree root and local base ref.'
  const draft = readJSON(process.execPath, [review, '--repo', repo, '--base', base, '--json'], 15000, failure)
  check(typeof draft?.head === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(draft.head) &&
    Number.isSafeInteger(draft.files) && draft.files >= 0 && Array.isArray(draft.checks), failure)
  const dirty = draft.checks.some(item => item?.id === 'dirty') ? ' Local edits excluded.' : ''
  if (!draft.files && draft.request === null) return 'No committed changes. Clipboard unchanged.' + dirty
  check(draft.files > 0 && typeof draft.request === 'string' && draft.request.includes(draft.head) &&
    draft.request.length <= 8192 && !/[^\x20-\x7e\n]/.test(draft.request), failure)
  copy(draft.request)
  return `Copied review for ${draft.head.slice(0, 8)} · ${draft.files} ${draft.files === 1 ? 'path' : 'paths'}.${dirty}`
}

function attention() {
  const failure = 'Counts unavailable. Check the Paseo CLI and local daemon on port 6767.'
  const list = (...args) => {
    // Reading the supervisor PID can fail in sandboxed launchers. Only use
    // the default loopback endpoint and never accept a host from Raycast.
    const rows = readJSON('paseo', [...args, '--host', '127.0.0.1:6767', '--json'], 4000, failure)
    check(Array.isArray(rows), failure)
    return rows
  }
  const active = new Map()
  for (const row of list('ls', '--global')) {
    if (row?.archivedAt || row?.background || row?.status === 'closed') continue
    check(validId(row?.id) && !active.has(row.id) &&
      ['idle', 'running', 'error', 'initializing'].includes(row.status), failure)
    active.set(row.id, row.status)
  }
  if (!active.size) return 'No active Paseo sessions.'
  let pending
  try {
    // The permission list can also contain archived and background agents.
    const requests = list('permit', 'ls')
    check(requests.every(row => validId(row?.agentId) && validId(row.id)), failure)
    pending = requests.filter(row => active.has(row.agentId)).length
  } catch {
    pending = 'unknown'
  }
  const count = status => Array.from(active.values()).filter(value => value === status).length
  return `Permissions ${pending} · Errors ${count('error')} · Running ${count('running')} · Idle ${count('idle')} · Starting ${count('initializing')}`
}

if (typeof import.meta.main !== 'boolean') {
  console.log('Install Node 22.18+ to run Paseo commands.')
  process.exitCode = 1
} else if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2)
  try {
    if (command === 'review' && args.length === 1) console.log(copyReview(args[0]))
    else if (command === 'attention' && !args.length) console.log(attention())
    else throw new CommandError('Use a single project alias for Review and no arguments for Attention.')
  } catch (error) {
    console.log(error instanceof CommandError ? error.message : 'Paseo command failed.')
    process.exitCode = 1
  }
}
