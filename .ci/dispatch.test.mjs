import assert from 'node:assert/strict'
import test from 'node:test'
import { act, mountDispatch } from './dispatch.host.mjs'

async function start(t, options) {
  const app = await mountDispatch(options)
  t.after(() => app.close())
  return app
}

const checkedAt = '2026-12-13T12:30:00Z'
const project = 'studio/atlas'
const mr = {
  iid: 42, title: 'UNTRUSTED_TITLE', source: 'UNTRUSTED_SOURCE', target: 'UNTRUSTED_TARGET',
  updatedAt: checkedAt, sha: 'a'.repeat(40), draft: false, conflict: false,
  pipeline: 'success', pipelineId: 951, mergeStatus: 'mergeable',
}
const snapshot = { checkedAt, projects: [{ project, items: [mr], issue: null, truncated: false }] }
const link = 'https://gitlab.com/studio/atlas/-/merge_requests/42'

test('sidebar and command reach the same live, host-scoped agent list without polling GitLab', async t => {
  const worker = { id: 'runner', project: 'Local worker' }
  const agents = [
    { id: 'shared', project: 'Remote project', hostId: 'remote', status: 'error' },
    { id: 'shared', project: 'Local project', status: 'idle', attentionReason: 'permission' },
    { id: 'helper', project: 'Hidden helper', status: 'error', background: true },
    worker,
  ]
  const app = await start(t, { agents, sidebar: true })
  assert.equal(app.registry.screen.id, 'dispatch')
  assert.equal(app.registry.command.id, 'open-dispatch')
  assert.equal(app.control('Dispatch').textContent, '1')
  await app.press('Dispatch')
  await app.registry.command.onSelect({ openScreen: app.openScreen })
  assert.deepEqual(app.screens, ['dispatch', 'dispatch'])
  assert.doesNotMatch(app.container.outerHTML, /PRIVATE_|Remote project|Hidden helper/)

  await app.press('Needs you')
  assert.match(app.text(), /Local project/)
  assert.doesNotMatch(app.text(), /Local worker/)
  await app.press('Open agent')
  assert.deepEqual(app.opened, [{ agentId: 'shared', serverId: 'desk' }])
  await app.press('In progress')
  assert.match(app.text(), /Local worker/)
  assert.doesNotMatch(app.text(), /Local project/)
  await app.press('Copy briefing')
  assert.match(app.copied[0], /Needs you · 1\nIn progress · 1/)
  assert.doesNotMatch(app.copied[0], /PRIVATE_|Local|Remote|Hidden/)

  await app.update([{ ...worker, status: 'idle', attentionReason: 'finished' }])
  assert.equal(app.control('Dispatch').textContent, '')
  assert.doesNotMatch(app.text(), /Local worker/)
  await app.press('Review')
  assert.match(app.text(), /Local worker/)
  assert.deepEqual(app.calls, [])
})

test('on-demand checks open canonical MR and pipeline links and keep repository text out of both copies', async t => {
  const timeout = { project: 'studio/slow', items: [], issue: 'timeout', truncated: false }
  const app = await start(t, { compact: true, reply: () => ({ checkedAt, projects: [...snapshot.projects, timeout] }) })
  assert.deepEqual(app.calls, [])
  await app.press('Check GitLab')
  assert.deepEqual(app.calls, [{ name: 'dispatch.snapshot', input: {} }])
  assert.deepEqual(app.urls, [])
  assert.deepEqual(app.copied, [])
  assert.match(app.text(), /studio\/slow/)
  await app.press('Needs you')
  assert.doesNotMatch(app.text(), /UNTRUSTED_TITLE/)
  await app.press('Review')
  assert.match(app.text(), /UNTRUSTED_TITLE/)
  await app.press('Open studio/atlas!42')
  await app.press('Pipeline for studio/atlas!42')
  assert.deepEqual(app.urls, [link, 'https://gitlab.com/studio/atlas/-/pipelines/951'])
  await app.press('Copy handoff for studio/atlas!42')
  await app.press('Copy briefing')
  assert.equal(app.copied.length, 2)
  assert.match(app.copied[0], /read-only/)
  assert.ok(app.copied[0].includes(mr.sha))
  assert.match(app.copied[1], /Partial coverage/)
  for (const text of app.copied) {
    assert.ok(text.includes(link))
    assert.doesNotMatch(text, /UNTRUSTED_|PRIVATE_/)
  }
  assert.equal(app.calls.length, 1)
})

test('a failed refresh clears stale results, hides daemon details and allows a fresh check', async t => {
  const app = await start(t, { reply(attempt) {
    if (attempt === 2) throw new Error('PRIVATE_DAEMON_ERROR')
    if (attempt === 3) return { checkedAt, projects: 'PRIVATE_MALFORMED_REPLY' }
    return snapshot
  } })
  await app.press('Check GitLab')
  assert.ok(app.control('Open studio/atlas!42'))
  for (const failure of ['daemon exception', 'invalid RPC response']) {
    await app.press('Refresh GitLab')
    assert.equal(app.control('Open studio/atlas!42'), undefined, failure)
    assert.match(app.text(), /Could not load GitLab/, failure)
    assert.doesNotMatch(app.container.outerHTML + app.toasts.join(), /PRIVATE_|UNTRUSTED_/, failure)
  }
  await app.press('Copy briefing')
  assert.doesNotMatch(app.copied[0], /studio\/atlas|PRIVATE_/)
  await app.press('Refresh GitLab')
  assert.ok(app.control('Open studio/atlas!42'))
  await app.render('remote')
  assert.equal(app.control('Open studio/atlas!42'), undefined)
  assert.equal(app.calls.length, 4)
})

test('a second click cannot duplicate a pending request and a late result cannot cross hosts', async t => {
  const pending = Promise.withResolvers()
  const app = await start(t, { reply: n => n === 1 ? pending.promise : { checkedAt, projects: [] } })
  await app.press('Check GitLab')
  await app.press('Check GitLab')
  assert.equal(app.calls.length, 1)
  await app.render('remote')
  assert.equal(app.calls.length, 1)
  await app.press('Check GitLab')
  await act(async () => pending.resolve(snapshot))
  assert.equal(app.calls.length, 2)
  assert.match(app.text(), /projects\.json/)
  assert.doesNotMatch(app.container.outerHTML, /studio\/atlas|UNTRUSTED_/)
  await app.press('Copy briefing')
  assert.doesNotMatch(app.copied[0], /studio\/atlas/)
})
