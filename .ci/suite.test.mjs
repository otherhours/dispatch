import assert from 'node:assert/strict'
import test from 'node:test'
import dispatch from '../dispatch/package.json' with { type: 'json' }
import { mountSuite } from './dispatch.host.mjs'
import { route } from '../dispatch/server/orchestrator/router.ts'

const active = { gitlab: true, planner: true, bots: true, usage: true, composer: true }
const status = { active, issue: null, conflicts: [] }
const checkedAt = '2026-12-13T12:30:00Z'
const catalog = [{ provider: 'codex', status: 'ready', modes: [{ id: 'auto' }], models: [
  { id: 'gpt-6-sol', contextWindowMaxTokens: 128000 }, { id: 'gpt-6-astra', contextWindowMaxTokens: 128000 },
] }]
const row = { iid: 17, title: 'UNTRUSTED', source: 'UNTRUSTED', target: 'main', sameProject: true,
  updatedAt: checkedAt, sha: 'a'.repeat(40), draft: false, conflict: false, pipeline: 'failed', pipelineId: 41, mergeStatus: 'ci_must_pass' }
const project = 'studio/widget'
const summary = { provider: 'codex', model: 'gpt-6-sol', role: 'Explorer', firstPass: 10, reworked: 0,
  failed: 0, updatedAt: new Date().toISOString() }
function reply(n, input, name) {
  switch (name) {
    case 'dispatch.snapshot': return { checkedAt, projects: [{ project, items: [row], issue: null, truncated: false }] }
    case 'dispatch.failures': return { issue: null, jobs: [{ id: 35, name: 'UNTRUSTED', stage: 'test', allowed: false }], truncated: false }
    case 'dispatch.ratings': return { evidence: [summary] }
    case 'otherhours.preview': return route(input, [], catalog)
    default: throw new Error(name)
  }
}

test('one Dispatch opens all five modules, carries CI into the planner and loads ratings without clipboard or URL state', async t => {
  const app = await mountSuite({ status, reply })
  t.after(() => app.close())
  assert.ok(app.control('Assistants'), app.text())
  assert.ok(app.control('Usage') && app.control('Ratings'))
  assert.ok(app.registry['panel:handoff'] && app.registry['composer:model-for-task'])
  assert.ok(app.registry['sidebar:assistants'])
  assert.deepEqual(Object.keys(app.registry).filter(k => k.startsWith('settings:')), ['settings:modules'])
  await app.press('Check GitLab')
  await app.press('Investigate CI for studio/widget!17')
  await app.press('Plan investigation for studio/widget!17')
  const task = app.control('Task description').value
  assert.ok(task.includes(row.sha) && task.includes('/jobs/35'))
  assert.doesNotMatch(task, /UNTRUSTED/)
  assert.deepEqual(app.screens, [])
  await app.press('Load saved ratings')
  await app.press('Preview team')
  assert.deepEqual(app.calls.map(c => c.name), ['dispatch.snapshot', 'dispatch.failures', 'dispatch.ratings', 'otherhours.preview'])
  const args = app.calls.at(-1).input
  assert.equal(args.intent, 'investigate')
  assert.deepEqual(args.evidence, [summary])
  assert.doesNotMatch(JSON.stringify(args), /studio|gitlab|UNTRUSTED|a{40}/)
  assert.deepEqual(app.copied, [])
  await app.press('Copy task and routing request')
  assert.ok(app.copied[0].startsWith(task))
  await app.render('remote')
  assert.equal(app.control('Task description'), undefined)
  assert.doesNotMatch(app.text(), /studio|UNTRUSTED/)
})

test('when all modules are off, only the inbox and settings remain and no integration is contacted', async t => {
  const flags = Object.fromEntries(Object.keys(active).map(key => [key, false]))
  const preferences = { status: 'ready', values: flags, revision: 'a', saving: false }
  const app = await mountSuite({ status: { ...status, active: flags }, preferences })
  t.after(() => app.close())
  assert.ok(app.control('Inbox'))
  for (const label of ['Check GitLab', 'Team planner', 'Assistants', 'Usage', 'Ratings']) assert.equal(app.control(label), undefined)
  assert.deepEqual(Object.keys(app.registry).sort(), ['command:open-dispatch', 'screen', 'settings:modules', 'sidebar'])
  await app.press('Settings')
  assert.deepEqual(app.screens, ['modules'])
  await app.render('desk', '@settings')
  assert.ok(app.control('Save modules'))
  assert.ok(app.text().includes('Dispatch v' + dispatch.version))
  assert.match(app.text(), /paseo plugin reload otherhours-dispatch/)
  assert.deepEqual(app.calls, [])
})
