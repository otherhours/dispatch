import assert from 'node:assert/strict'
import test from 'node:test'
import { act, mountDispatch, mountHandoff, mountPlanner } from './dispatch.host.mjs'
import { investigationDraft } from '../dispatch/client/queue.ts'
import { suggestTask, taskLengthLimit } from '../dispatch/shared/orchestrator/task-intent.ts'
import { route } from '../dispatch/server/orchestrator/router.ts'

const project = 'studio/atlas'
const sha = 'a'.repeat(40)
const checkedAt = '2026-12-13T12:30:00Z'
const failed = {
  iid: 42, title: 'UNTRUSTED_TITLE', source: 'UNTRUSTED_BRANCH', target: 'main',
  sameProject: true, updatedAt: checkedAt, sha, draft: false, conflict: false,
  pipeline: 'failed', pipelineId: 951, mergeStatus: 'ci_must_pass',
}
const snapshot = { checkedAt, projects: [{ project, items: [failed], issue: null, truncated: false }] }
const jobs = { issue: null, truncated: false, jobs: [
  { id: 32, name: 'UNTRUSTED_JOB', stage: 'test', allowed: false, exitCode: 1 },
  { id: 33, name: 'UNTRUSTED_OTHER', stage: 'test', allowed: true },
] }
test('even a full Dispatch investigation fits in the local task field', () => {
  const project = 'group/' + 's'.repeat(249)
  const id = Number.MAX_SAFE_INTEGER
  const draft = investigationDraft({ project, projectIndex: 0, item: { ...failed, iid: id, pipelineId: id } }, {
    ...jobs, truncated: true, jobs: Array.from({ length: 5 }, (_, i) => ({ ...jobs.jobs[0], id: id - i })),
  })
  assert.ok(draft.length <= taskLengthLimit)
  assert.equal(suggestTask(draft)?.intent, 'investigate')
})

const catalog = [{ provider: 'codex', status: 'ready', modes: [{ id: 'auto' }],
  models: [{ id: 'gpt-6-sol', contextWindowMaxTokens: 128000 }] }]

async function check(t, result) {
  const app = await mountDispatch({ reply: (_, input, name) => name === 'dispatch.snapshot' ? snapshot : result })
  t.after(() => app.close())
  await app.press('Check GitLab')
  assert.equal(app.calls.length, 1)
  await app.press('Investigate CI for studio/atlas!42')
  return app
}

test('a failed job produces a read-only investigation and a structured routing request', async t => {
  const app = await check(t, jobs)
  assert.deepEqual(app.calls[1], { name: 'dispatch.failures', input: {
    projectIndex: 0, expectedProject: project, iid: 42, sha, pipelineId: 951,
  } })
  assert.equal(app.copied.length, 0)
  await app.press('Open job 32 for studio/atlas!42')
  assert.deepEqual(app.urls, ['https://gitlab.com/studio/atlas/-/jobs/32'])
  await app.press('Copy investigation for studio/atlas!42')
  const [draft] = app.copied
  assert.ok(draft.includes(sha) && draft.includes(app.urls[0]))
  assert.match(draft, /read-only/)
  assert.doesNotMatch(draft, /UNTRUSTED|jobs\/33|PRIVATE_/)
  await app.press('Hide jobs for studio/atlas!42')
  assert.equal(app.control('Copy investigation for studio/atlas!42'), undefined)

  const planner = await mountPlanner({ reply: (_, input) => route(input, [], catalog) })
  t.after(() => planner.close())
  await planner.press('Describe task')
  await planner.enter('Task description', draft)
  await planner.press('Suggest')
  await planner.press('Add budget')
  await planner.enter('Codex remaining (%)', '80')
  assert.equal(planner.calls.length, 0)
  await planner.press('Preview team')
  assert.equal(planner.calls[0].input.intent, 'investigate')
  assert.equal(planner.calls[0].input.limits.length, 1)
  assert.match(planner.text(), /Explorer/)
  assert.doesNotMatch(planner.text(), /Builder/)
  assert.equal(planner.copied.length, 0)
  await planner.press('Copy routing request')
  assert.match(planner.copied[0], /investigate/)
  assert.doesNotMatch(JSON.stringify([planner.calls, planner.copied]), /gitlab\.com|studio\/atlas|a{40}|UNTRUSTED|PRIVATE_/)
})

test('a changed head prevents copying, and replies from the old host cannot reach the new one', async t => {
  const stale = await check(t, { issue: 'stale', truncated: false, jobs: [] })
  assert.match(stale.text(), /changed. Refresh GitLab/)
  assert.equal(stale.control('Copy investigation for studio/atlas!42'), undefined)
  const pending = Promise.withResolvers()
  const other = await check(t, pending.promise)
  await other.render('remote')
  await act(async () => pending.resolve(jobs))
  assert.doesNotMatch(other.text(), /UNTRUSTED|studio\/atlas/)
  assert.equal(other.control('Open job 32 for studio/atlas!42'), undefined)
  assert.deepEqual(other.copied, [])
})

test('handoff freezes the first pause, stays private until copied and resets on host switch', async t => {
  const agent = { id: 'a', project: 'Atlas', branch: 'fix/reconnect', diffStat: { additions: 3, deletions: 1 } }
  const remote = { ...agent, hostId: 'remote', branch: 'remote-branch' }
  const app = await mountHandoff({ agentId: 'a', agents: [agent, remote] })
  t.after(() => app.close())
  let opened
  await app.registry.command.onSelect({ openPanel: id => { opened = id } })
  assert.equal(opened, 'handoff')
  assert.equal(opened, app.registry.panel.id)
  await app.enter('Objective', 'Check the failing job')
  await app.press('Capture next pause')
  await app.update([{ ...agent, status: 'idle', attentionReason: 'permission' }, remote])
  await app.update([{ ...agent, diffStat: { additions: 56, deletions: 9 } }, remote])
  assert.match(app.text(), /Captured · Permission requested/)
  assert.deepEqual(app.copied, [])
  await app.press('Copy handoff')
  assert.match(app.copied[0], /Check the failing job/)
  assert.match(app.copied[0], /\+3 \/ −1 lines/)
  assert.doesNotMatch(app.copied[0], /PRIVATE_|\+56|remote-branch/)
  await app.press('Use live status')
  assert.match(app.text(), /\+56 \/ −9 lines/)
  await app.render('remote')
  assert.equal(app.control('Objective').value, '')
  assert.match(app.text(), /remote-branch/)
  assert.doesNotMatch(app.text(), /Check the failing job|fix\/reconnect/)
  assert.deepEqual(app.calls, [])
})
