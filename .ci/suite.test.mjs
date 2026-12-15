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
  if (name === "dispatch.goals") return { goals: [], workspaces: [], bots: [], more: false }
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
  assert.ok(app.control("Goal"))
  await app.press("Inbox")
  await app.press('Check GitLab')
  await app.press('Investigate CI for studio/widget!17')
  await app.press('Plan investigation for studio/widget!17')
  const task = app.control('Task description').value
  assert.ok(task.includes(row.sha) && task.includes('/jobs/35'))
  assert.doesNotMatch(task, /UNTRUSTED/)
  assert.deepEqual(app.screens, [])
  await app.press('Load saved ratings')
  await app.press('Preview team')
  assert.deepEqual(app.calls.map(c => c.name), ["dispatch.goals", "dispatch.snapshot", "dispatch.failures", "dispatch.ratings", "otherhours.preview"])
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

test('Goals on a compact screen submits the selected repository, Bot and schedule once across a lost response', async t => {
  const board = {
    goals: [], more: false,
    workspaces: [
      { id: 'ws-a', repo: 'Widget', name: 'main', project: 'p' },
      { id: 'ws-b', repo: 'Demo', name: 'docs', project: 'q' },
    ],
    bots: [{ id: 'primary', name: 'Reviewer', description: 'Check a diff', model: 'gpt-6-sol' }],
  }
  const requests = []
  const app = await mountSuite({ status, compact: true, reply(n, input, name) {
    assert.equal(name, 'dispatch.goals')
    if (input.op === 'create') {
      requests.push(input)
      if (requests.length === 1) throw Error('lost acknowledgement')
    }
    return board
  } })
  t.after(() => app.close())
  await app.enter('Goal', 'Review the latest change')
  await app.press('Choose workspace')
  await app.press('Demo · docs')
  await app.press('Auto-assign')
  await app.press('Reviewer')
  await app.press('Options')
  await app.press('Every stage')
  await app.enter('Budget percentage', '48')
  await app.press('Schedule')
  await app.enter('Local date and time', '2040-02-31 13:00')
  assert.match(app.text(), /valid future/)
  await app.press('In 1 hour')
  await app.press('Schedule goal')
  await app.press('Retry submission')
  assert.equal(requests.length, 2)
  assert.deepEqual(requests[0], requests[1])
  const { key, at, ...payload } = requests[0]
  assert.ok(at > Date.now())
  assert.match(key, /^goal_/)
  assert.deepEqual(payload, { op: 'create', text: 'Review the latest change', workspace: 'ws-b', bot: 'primary', policy: 'stage', budget: 48 })
  assert.equal(app.control('Goal').value, '')
})

test('approval uses the displayed revision, opens the matching worker, and never grants provider permission', async t => {
  const id = '39c140c4-0786-41af-a2e4-6698457fe541'
  const agent = '983a217f-f277-4859-b4c5-0c46a2819b3c'
  const goal = { id, revision: 9, text: 'Fix the layout', workspace: 'ws', name: 'main', repo: 'Demo',
    policy: 'edits', created: 1000, updated: 1000, intent: 'change', complexity: 'standard', ui: true,
    status: 'approval', branch: 'dispatch/goal-' + id, base: 'a'.repeat(40), index: 0, notes: [], activity: [],
    stages: [[{ name: 'Builder', provider: 'codex/gpt-6-sol', reason: 'Selected', write: true, task: 'Implement', state: 'waiting' }]] }
  const app = await mountSuite({ status, reply(n, input) {
    if (input.op === 'control') {
      goal.status = 'permission'
      Object.assign(goal.stages[0][0], { agent, state: 'permission' })
    }
    return { goals: [structuredClone(goal)], workspaces: [], bots: [], more: false }
  } })
  t.after(() => app.close())
  await app.press('Expand Fix the layout')
  await app.press('Approve stage')
  assert.deepEqual(app.calls.at(-1).input, { op: 'control', action: 'approve', id, revision: 9 })
  assert.equal(app.control('Approve stage'), undefined)
  await app.press('Open Builder agent')
  assert.deepEqual(app.opened, [{ agentId: agent, serverId: 'desk' }])
  assert.equal(app.calls.filter(x => x.input.op !== 'list').length, 1)
})
