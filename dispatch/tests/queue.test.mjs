import assert from 'node:assert/strict'
import test from 'node:test'
import { briefing, buildReviews, classify, handoff, mrLink, sessionSignal } from '../client/queue.ts'

const checkedAt = '2026-01-31T23:59:00.000Z'
const project = 'group/subgroup/project'
const counts = { running: 1, attention: 3, review: 2 }
function item(iid, overrides = {}) {
  return {
    iid, source: 'feature-' + iid, target: 'main', title: 'Do not paste this title',
    sameProject: true, sha: 'f'.repeat(40), updatedAt: checkedAt, draft: false,
    pipeline: 'success', pipelineId: 4, mergeStatus: 'mergeable', conflict: false,
    ...overrides,
  }
}
const snapshot = (...items) => ({ checkedAt, projects: [{ project, items, truncated: false, issue: null }] })

test('only actionable sessions appear, with permission and errors first', () => {
  const session = { status: 'running', background: false, requiresAttention: true, attentionReason: 'permission' }
  assert.equal(sessionSignal({ ...session, background: true }), null)
  assert.equal(sessionSignal({ ...session, status: 'closed' }), null)
  assert.equal(sessionSignal({ status: 'idle' }), null)
  assert.equal(sessionSignal(session).label, 'Permission')
  assert.equal(sessionSignal({ status: 'error' }).lane, 'attention')
  assert.equal(sessionSignal({ ...session, attentionReason: 'other' }).lane, 'attention')
  assert.equal(sessionSignal({ status: 'running' }).lane, 'running')
  assert.equal(sessionSignal({ status: 'idle', backgroundWork: { count: 1 } }).lane, 'running')
  assert.equal(sessionSignal({ ...session, attentionReason: 'finished', status: 'idle' }).lane, 'review')
})

test('an unverified head, missing pipeline, or unresolved review never earns a pass', () => {
  const signal = overrides => classify(item(1, overrides), [])
  assert.equal(signal({}).label, 'Checks passed')
  assert.equal(signal({ sha: 'a'.repeat(64) }).label, 'Checks passed')
  for (const sha of ['', 'a'.repeat(52), 'g'.repeat(40)]) assert.equal(signal({ sha }).label, 'Verify status')
  for (const pipeline of ['skipped', 'unknown', '']) assert.equal(signal({ pipeline }).label, 'Verify status')
  for (const mergeStatus of ['security_policies_violations', 'not_approved', 'external_status_checks',
    'need_rebase', 'jira_association', 'locked_lfs_files', 'requested_changes', 'discussions_not_resolved']) {
    assert.equal(signal({ mergeStatus }).lane, 'attention')
  }
  assert.equal(signal({ mergeStatus: 'unknown' }).label, 'Verify status')
  assert.equal(signal({ draft: true }).lane, 'running')
  assert.equal(signal({ draft: true, pipeline: 'failed' }).lane, 'attention')
  assert.equal(signal({ mergeStatus: 'ci_still_running' }).lane, 'running')
})

test('conflicts and failures precede active work and completed checks', () => {
  const set = snapshot(item(1), item(2, { pipeline: 'running' }), item(3, { conflict: true }),
    item(4, { pipeline: 'failed' }), item(5, { mergeStatus: 'not_approved' }))
  assert.deepEqual(buildReviews(set).map(r => r.item.iid), [3, 4, 5, 2, 1])
  assert.deepEqual(buildReviews(null), [])
})

test('branch stack hints stay within one target project and exclude ambiguous bases', () => {
  const set = snapshot(item(1), item(2, { target: 'feature-1' }), item(3, { sameProject: false }),
    item(4, { target: 'feature-3' }))
  set.projects.push({ ...set.projects[0], project: 'group/another', items: [item(5, { target: 'feature-1' })] })
  const reviews = buildReviews(set)
  const base = reviews.find(r => r.item.iid === 1)
  assert.deepEqual(base.dependentIds, [2])
  assert.equal(base.signal.label, 'Check stack')
  assert.match(handoff(base), /!2 targeting/)
  assert.deepEqual(reviews.find(r => r.item.iid === 3).dependentIds, [])
})

test('clipboard output uses canonical MR references and a fixed vocabulary', () => {
  const set = snapshot(item(3, { title: 'private message', source: 'private-source', target: 'private-target' }))
  set.projects[0].truncated = true
  const reviews = buildReviews(set)
  const task = handoff(reviews[0])
  const report = briefing(counts, reviews, set)
  for (const text of [report, task]) {
    assert.ok(text.includes('https://gitlab.com/group/subgroup/project/-/merge_requests/3'))
    assert.doesNotMatch(text, /private/)
  }
  assert.ok(task.includes('f'.repeat(40)))
  assert.match(task, /read-only/)
  assert.match(report, /Partial coverage/)
  assert.match(briefing(counts, [], null), /not checked/)
  assert.match(briefing(counts, [], { ...set, checkedAt: 'invalid' }), /time unknown/)
  assert.match(briefing(counts, [], { checkedAt, projects: [] }), /No GitLab projects/)
})

test('unsafe or incomplete references stay out of links and the board', () => {
  for (const name of ['group', '../repo', 'group/a.git', 'group/repo.?', 'group/%20', 'https://example.org/o/r']) {
    assert.throws(() => mrLink(name, 1))
    assert.deepEqual(buildReviews({ checkedAt, projects: [{ project: name, items: [item(4)] }] }), [])
  }
  for (const iid of [0, -1, '3', 5.5, 2 ** 54]) assert.throws(() => mrLink(project, iid))
  const set = snapshot(item(4))
  set.projects[0].issue = 'unavailable'
  assert.deepEqual(buildReviews(set), [])
  assert.match(briefing(counts, [], set), /Partial coverage/)
})
