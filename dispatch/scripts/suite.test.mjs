// Each server boots with an isolated home. No real account, agent or daemon.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import contribute from '../index.server.ts'
import { startup } from '../server/modules.ts'
import { legacy } from '../shared/modules.ts'

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'suite-'))
  const previous = { HOME: process.env.HOME, PASEO_HOME: process.env.PASEO_HOME }
  process.env.HOME = process.env.PASEO_HOME = home
  const options = join(home, 'plugin-settings', 'otherhours-dispatch')
  mkdirSync(options, { recursive: true })
  const write = (p, data) => writeFileSync(p, JSON.stringify(data))
  const config = plugins => write(join(home, 'config.json'), { version: 1, plugins })
  const save = (values, version = 1) => write(join(options, 'modules.json'), { version, values })
  const handlers = new Map(), settings = new Set(), hooks = []
  const hook = name => { hooks.push(name); return () => {} }
  let close
  function start() {
    close = contribute({
      registerSettings(definition) {
        assert.ok(!settings.has(definition.id))
        settings.add(definition.id)
        return { read: async () => ({ status: 'ready', values: definition.schema.parse({}) }) }
      },
      handle(contract, call) {
        assert.ok(!handlers.has(contract.name), 'Duplicate RPC ' + contract.name)
        handlers.set(contract.name, (input = {}) => call(contract.input.parse(input), {}))
      },
      on: hook, addHook: hook,
    })
  }
  t.after(async () => {
    close?.()
    await delay(50)
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(home, { recursive: true, force: true })
  })
  return { home, config, save, start, handlers, hooks, settings }
}

const all = { planner: true, composer: true, gitlab: true, usage: true, bots: true }
const none = Object.fromEntries(Object.keys(all).map(k => [k, false]))

test('default install registers the inbox and router without starting log or assistant services', t => {
  const { home, start, handlers, settings } = fixture(t)
  start()
  assert.deepEqual(handlers.get('dispatch.modules')().active, { ...all, bots: false, usage: false })
  assert.deepEqual([...settings], ['modules'])
  assert.ok(handlers.has('dispatch.snapshot') && handlers.has('otherhours.preview'))
  assert.ok(!handlers.has('assistants') && !handlers.has('usage.report'))
  assert.ok(!existsSync(join(home, 'plugin-data')))
})

test('an enabled standalone plugin takes precedence, malformed settings fail closed', t => {
  const { home, save, config, start, handlers, hooks } = fixture(t)
  save(all)
  config(Object.fromEntries(Object.values(legacy).map(id => [id, { enabled: true }])))
  const state = startup(home)
  assert.deepEqual(state.conflicts.sort(), Object.keys(legacy).sort())
  assert.deepEqual(state.active, { ...none, gitlab: true })
  config({ 'personal-assistants': { enabled: false } })
  assert.deepEqual(startup(home).active, all)
  save(all, 2)
  assert.equal(startup(home).issue, 'settings')
  save({ ...all, bots: 'yes' })
  assert.deepEqual(startup(home).active, none)
  save(none)
  start()
  assert.deepEqual([...handlers.keys()], ['dispatch.modules'])
  assert.equal(hooks.length, 0)
})

test('one host enables every service without duplicate RPCs and reads aggregate ratings from the previous data path', async t => {
  const { home, save, config, start, handlers, settings } = fixture(t)
  save(all)
  config({ 'personal-assistants': { enabled: false }, 'agent-usage-plugin': { enabled: false } })
  const dir = join(home, 'plugin-data', 'agent-usage-plugin')
  mkdirSync(dir, { recursive: true })
  const rating = { id: '27e78379-93c7-4cc1-a561-e91bc8e93cb0', at: Date.now() - 1000, role: 'Builder',
    provider: 'codex', model: 'gpt-6-sol', outcome: 'firstPass' }
  writeFileSync(join(dir, 'task-ratings.json'), JSON.stringify({ ratings: [rating], revision: 'empty' }))
  start()
  assert.ok(handlers.has('assistants') && handlers.has('otherhours.preview') && handlers.has('dispatch.failures'))
  assert.ok(settings.has('approvals') && settings.has('modules'))
  const { evidence } = await handlers.get('dispatch.ratings')()
  assert.deepEqual(evidence, [{ provider: 'codex', model: rating.model, role: 'Builder',
    updatedAt: new Date(rating.at).toISOString(), firstPass: 1, reworked: 0, failed: 0 }])
  assert.ok(existsSync(join(home, 'plugin-data', 'personal-assistants')))
  assert.throws(() => handlers.get('dispatch.ratings')({ agentId: 'private' }))
  save(none)
  assert.deepEqual(handlers.get('dispatch.modules')().active, all)
  assert.deepEqual(startup(home).active, none)
})

test('each editable assistant starter preserves the chosen host settings and only fills a blank draft', async () => {
  const { starters, startProfile } = await import('../shared/bots/starters.ts')
  const { profile } = await import('../shared/bots/bots.ts')
  const draft = { name: '', role: '', portrait: 'bean', color: '#80B9E8', delegationNote: '' }
  assert.equal(new Set(starters.map(s => s.name)).size, 6)
  for (const starter of starters) {
    const filled = startProfile(draft, starter.name)
    assert.ok(profile.safeParse(filled).success)
    assert.equal(filled.role, starter.role)
    assert.equal(filled.name, starter.name)
    assert.deepEqual(Object.keys(filled).sort(), Object.keys(draft).sort())
    assert.equal(startProfile(filled, 'PM'), filled)
  }
  assert.equal(startProfile(draft, 'unknown'), draft)
  for (const key of ['role', 'name', 'delegationNote']) {
    const edited = { ...draft, [key]: 'Custom text' }
    assert.equal(startProfile(edited, 'Reviewer'), edited)
  }
})

test('preference import is opt-in, never copies extraction consent or overwrites either configuration', async t => {
  const { spawnSync } = await import('node:child_process')
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const { home, config } = fixture(t)
  const source = join(home, 'plugin-settings', 'personal-assistants')
  const target = join(home, 'plugin-settings', 'otherhours-dispatch', 'approvals.json')
  mkdirSync(source)
  const raw = JSON.stringify({ version: 1, values: { approveSkillChanges: true, autoExtractMemories: true,
    memorySameProviderOnly: false, globalContext: 'PRIVATE' } })
  writeFileSync(join(source, 'approvals.json'), raw)
  function run(...args) {
    const res = spawnSync(process.execPath, [fileURLToPath(new URL('./import-preferences.mjs', import.meta.url)), ...args],
      { encoding: 'utf8', env: { HOME: home, PASEO_HOME: home } })
    assert.doesNotMatch(res.stdout + res.stderr, /PRIVATE/)
    return res.status
  }
  assert.equal(run(), 0)
  assert.equal(existsSync(target), false)
  config({ 'personal-assistants': { enabled: true } })
  assert.equal(run('--apply'), 1)
  config({ 'personal-assistants': { enabled: false } })
  assert.equal(run('--apply'), 0)
  assert.deepEqual(JSON.parse(readFileSync(target)).values, {
    globalContext: 'PRIVATE', approveSkillChanges: true, autoExtractMemories: false, memorySameProviderOnly: true,
  })
  assert.equal(run('--apply'), 1)
  assert.equal(readFileSync(join(source, 'approvals.json'), 'utf8'), raw)
})
