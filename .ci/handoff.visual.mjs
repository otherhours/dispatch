import assert from 'node:assert/strict'
import { mountHandoff } from './dispatch.host.mjs'
import { checkPreviews, previewFrame } from './preview-browser.mjs'

const agent = { id: 'worker', project: 'Atlas', branch: 'fix/reconnect', provider: 'Codex', model: 'GPT-5.4',
  diffStat: { additions: 17, deletions: 4 } }
const frames = []
for (const width of [320, 390, 768, 1300]) {
  const app = await mountHandoff({ agentId: agent.id, agents: [agent], compact: width < 740 })
  try {
    if (width === 390 || width === 1300) {
      await app.enter('Objective', 'Preserve the session after reconnecting')
      await app.enter('Checks and results', 'The reconnect test passes locally.')
      await app.press('Capture next pause')
      await app.update([{ ...agent, status: 'idle', attentionReason: 'permission' }])
      assert.ok(app.control('Use live status'))
    }
    assert.ok(app.control('Copy handoff'))
    frames.push(previewFrame(app.container, 'handoff-' + width, width))
  } finally {
    await app.close()
  }
}

if (process.env.CI === 'true') await checkPreviews(frames)
else console.log('Prepared four Handoff previews. Browser checks and PNG artifacts run in CI.')
