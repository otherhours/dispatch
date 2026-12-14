import assert from 'node:assert/strict'
import { mountSuite } from './dispatch.host.mjs'
import { checkPreviews, previewFrame } from './preview-browser.mjs'
const frames = []
const active = { gitlab: true, planner: true, composer: true, bots: true, usage: true }
for (const width of [320, 390, 810, 1300]) {
  const app = await mountSuite({
    compact: width < 740, status: { active, conflicts: [], issue: null },
    preferences: { status: 'ready', values: active, revision: '1', saving: false },
    agents: [{ id: '1', project: 'Workshop', branch: 'feature/reconnect', status: 'idle', attentionReason: 'permission' }],
  })
  try {
    assert.ok(app.control('Inbox') && app.control('Team planner') && app.control('Assistants'))
    frames.push(previewFrame(app.container, 'suite-inbox-' + width, width))
    await app.render('desk', '@settings')
    assert.ok(app.control('Save modules'))
    frames.push(previewFrame(app.container, 'suite-settings-' + width, width))
  } finally { await app.close() }
}
if (process.env.CI === 'true') await checkPreviews(frames)
else console.log('Prepared eight Dispatch inbox and settings previews.')
