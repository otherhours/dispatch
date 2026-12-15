import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { engine } from '../server/goals/index.ts'
import { goalsRpc } from '../shared/goals.ts'

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'dispatch-goals-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const source = join(home, 'repo')
  mkdirSync(source)
  const git = (...args) => execFileSync('git', args, { cwd: source, stdio: 'pipe' })
  git('init', '-b', 'main')
  writeFileSync(join(source, 'README'), 'base')
  git('add', 'README')
  git('-c', 'user.name=Demo', '-c', 'user.email=demo@example.org', '-c', 'core.hooksPath=/dev/null', 'commit', '-m', 'base')
  writeFileSync(join(source, 'README'), 'private change')
  const launches = [], agents = new Map(), workspaces = new Map(), cancelled = []
  let refuse = false
  const w = { id: 'workspace', workspaceDirectory: source, name: 'main', projectId: 'project', projectDisplayName: 'Demo', projectKind: 'git' }
  const paseo = {
    workspaces: {
      list: async () => ({ entries: [w], pageInfo: {} }),
      ref: id => workspaces.get(id),
      async open(directory) {
        const id = randomUUID()
        const workspace = { id, refresh: async () => ({ workspaceDirectory: directory }), setMetadata: async () => {},
          agents: { async create(request) {
            launches.push(request)
            if (refuse) {
              request.onEvent({ phase: 'failed', outcomeUnknown: false })
              throw Error('synthetic rejection')
            }
            const agent = { id: request.agentId, workspaceId: id, cwd: directory, metadata: request.metadata,
              status: 'running', pendingPermissions: [], report: '---\n\nDONE: Verified fixture' }
            agents.set(agent.id, { agent, refresh: async () => ({ agent }), timeline: {
              refetch: async () => ({ agent, entries: [
                { turnId: agent.id, seqStart: 1, seqEnd: 1, item: { type: 'user_message', clientMessageId: request.clientMessageId } },
                { turnId: agent.id, seqStart: 2, seqEnd: 2, item: { type: 'assistant_message', text: agent.report } },
              ] }),
            } })
            return { id: agent.id }
          } },
        }
        workspaces.set(id, workspace)
        return workspace
      },
    },
    agents: { ref: id => agents.get(id) ?? { refresh: async () => null } },
    config: { get: async () => ({ config: {} }) },
    providers: { waitForReady: async () => ({ entries: [{ provider: 'codex', status: 'ready',
      models: [{ id: 'gpt-6-astra', isDefault: true }, { id: 'gpt-6-sol' }], modes: [{ id: 'auto' }] }] }) },
  }
  const restart = () => engine(home, { bots: true, usage: false }, new AbortController().signal)
  let runner = restart()
  const board = async input => goalsRpc.output.parse(await runner.board(paseo, goalsRpc.input.parse(input)))
  const latest = async () => (await board({ op: 'list' })).goals[0]
  const create = async opts => (await board({ op: 'create', key: randomUUID(), workspace: w.id,
    policy: 'edits', text: 'Redesign the settings screen', ...opts })).goals[0]
  async function tick() {
    for (const id of await runner.ready()) await runner.step({ paseo, cancel: async id => { cancelled.push(id) } }, id)
    return latest()
  }
  const control = async (action, options = {}) => {
    const { id, revision } = await latest()
    const reply = await board({ op: 'control', id, revision, action, ...options })
    assert.equal(reply.error, undefined)
    return reply.goals[0]
  }
  return { home, source, launches, agents, cancelled, create, tick, control, board, latest,
    refuse: value => { refuse = value }, restart: () => { runner = restart() },
    finish: () => { for (const { agent } of agents.values()) agent.status = 'idle' } }
}

test('isolates committed HEAD, waits for all handoffs across restart and never duplicates a turn', async t => {
  const f = fixture(t)
  const key = randomUUID()
  const original = await f.create({ key })
  assert.equal((await f.create({ key })).id, original.id)
  const g = await f.tick()
  assert.equal(g.status, 'running')
  assert.equal(readFileSync(join(g.directory, 'README'), 'utf8'), 'base')
  assert.equal(f.launches.length, 2)
  assert.ok(f.launches.every(r => r.config.options.sandbox_mode === 'read-only' && !r.config.provider.includes('astra')))
  f.restart()
  const [first, second] = [...f.agents.values()]
  first.agent.status = 'idle'
  second.agent.pendingPermissions.push({})
  assert.equal((await f.tick()).status, 'permission')
  assert.equal(f.launches.length, 2)
  second.agent.pendingPermissions = []
  await f.control('note', { note: 'Preserve tab order' })
  f.finish()
  await f.tick()
  const approval = await f.tick()
  assert.equal(approval.status, 'approval')
  assert.equal(f.launches.length, 2)
  const stale = await f.board({ op: 'control', id: g.id, revision: g.revision, action: 'approve' })
  assert.match(stale.error, /changed/)
  await f.control('approve')
  await f.tick()
  assert.equal(f.launches.length, 3)
  assert.match(f.launches[2].prompt, /Preserve tab order/)
  assert.match(f.launches[2].prompt, /Verified fixture/)
  assert.equal(f.launches[2].config.options.sandbox_mode, 'workspace-write')
  writeFileSync(join(g.directory, 'README'), 'new')
  await f.control('pause')
  f.finish()
  assert.equal((await f.tick()).status, 'paused')
  await f.control('resume')
  await f.tick()
  assert.equal(f.launches.length, 5)
  f.finish()
  const done = await f.tick()
  assert.equal(done.status, 'completed')
  assert.deepEqual(done.changedFiles, ['README'])
  assert.equal(readFileSync(join(f.source, 'README'), 'utf8'), 'private change')
  assert.equal((await f.create({ follow: g.id, text: 'Inspect this update' })).directory, g.directory)
})

test('a rejected creation requires explicit retry and cancellation waits for the worker', async t => {
  const f = fixture(t)
  await f.create({ text: 'Explain the README' })
  f.refuse(true)
  assert.equal((await f.tick()).status, 'failed')
  await f.tick()
  assert.equal(f.launches.length, 1)
  f.refuse(false)
  await f.control('retry')
  await f.tick()
  assert.equal(f.launches.length, 2)
  await f.control('cancel')
  assert.equal((await f.tick()).status, 'cancelling')
  assert.deepEqual(f.cancelled, [f.launches[1].agentId])
  f.finish()
  assert.equal((await f.tick()).status, 'cancelled')
})

test('scheduled work survives restart, honors budget and fails closed on an unconfirmed report', async t => {
  const f = fixture(t)
  await f.create({ text: 'Review this change', at: Date.now() + 90000, budget: 0 })
  f.restart()
  assert.equal((await f.tick()).status, 'scheduled')
  await f.control('now')
  assert.equal((await f.tick()).status, 'failed')
  assert.equal(f.launches.length, 0)
  await f.control('retry', { budget: 30 })
  await f.tick()
  f.finish()
  f.agents.get(f.launches[0].agentId).agent.report = 'Still working'
  assert.equal((await f.tick()).status, 'failed')
})

test('bot assignment uses saved role without exposing it in the board', async t => {
  const f = fixture(t)
  const dir = join(f.home, 'plugin-data', 'personal-assistants')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'assistants.json'), JSON.stringify([{ id: 'primary', name: 'Robin',
    role: 'Private role instruction', delegationNote: 'Review a patch', agentConfig: { provider: 'codex', model: 'gpt-6-sol' } }]))
  await f.create({ bot: 'primary', policy: 'stage', text: 'Review this change' })
  await f.tick()
  await f.control('approve')
  const g = await f.tick()
  assert.equal(g.stages[0][0].name, 'Robin')
  assert.match(f.launches[0].prompt, /Private role instruction/)
  assert.doesNotMatch(JSON.stringify(g), /Private role instruction/)
})


for (const action of ['pause', 'cancel', 'recover']) {
  test('restart between durable claim and delivery · ' + action, async t => {
    const f = fixture(t)
    await f.create({ text: 'Check this fixture' })
    const g = await f.tick()
    const file = join(f.home, 'plugin-data', 'otherhours-dispatch', 'goals-v1.json')
    const rows = JSON.parse(readFileSync(file, 'utf8'))
    const worker = rows[0].stages[0][0]
    worker.state = 'starting'
    worker.started = Date.now() - 65000
    rows[0].requests = { [worker.agent]: f.launches[0].prompt }
    writeFileSync(file, JSON.stringify(rows))
    f.agents.clear()
    f.restart()
    if (action === 'recover') {
      await f.tick()
      assert.equal(f.launches.length, 2)
      for (const key of ['prompt', 'idempotencyKey', 'agentId', 'clientMessageId', 'config']) {
        assert.deepEqual(f.launches[0][key], f.launches[1][key])
      }
      f.finish()
      assert.equal((await f.tick()).status, 'completed')
    } else {
      await f.control(action)
      assert.equal((await f.tick()).status, 'uncertain')
      assert.equal(f.launches.length, 1)
      assert.equal((await f.control('detach')).status, 'detached')
      const r = await f.board({ op: 'create', key: randomUUID(), text: 'Fix the docs', workspace: 'workspace', policy: 'auto', follow: g.id })
      assert.match(r.error, /Follow-up requires/)
    }
  })
}

test('a scheduled Bot cannot silently swap its role or escalate read-only access', async t => {
  const f = fixture(t)
  const dir = join(f.home, 'plugin-data', 'personal-assistants')
  mkdirSync(dir, { recursive: true })
  const profile = { id: 'primary', name: 'Helper', role: 'Review', agentConfig: { provider: 'codex', options: { sandbox_mode: 'read-only' } } }
  const save = () => writeFileSync(join(dir, 'assistants.json'), JSON.stringify([profile]))
  save()
  await f.create({ text: 'Change the title', policy: 'auto', bot: 'primary' })
  assert.match((await f.tick()).issue, /read-only/)
  await f.create({ text: 'Check this fixture', bot: 'primary', at: Date.now() + 50000 })
  profile.role = 'New role'
  save()
  await f.control('now')
  assert.match((await f.tick()).issue, /profile changed/)
  assert.equal(f.launches.length, 0)
})
