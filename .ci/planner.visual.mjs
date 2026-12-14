import assert from 'node:assert/strict'
import { mountPlanner } from './dispatch.host.mjs'
import { checkPreviews, previewFrame } from './preview-browser.mjs'
import { route } from '../dispatch/server/orchestrator/router.ts'

const catalog = [{ provider: 'codex', status: 'ready', modes: [{ id: 'auto' }], models: [
  { id: 'gpt-6-sol', contextWindowMaxTokens: 128000 }, { id: 'gpt-6-astra', contextWindowMaxTokens: 128000 },
] }]
const frames = []
for (const width of [320, 390, 810, 1300]) {
  const app = await mountPlanner({ compact: width < 810, reply: (_, input) => route(input, [], catalog) })
  try {
    if (width === 320 || width === 1300) {
      await app.press('Describe task')
      await app.enter('Task description', 'Refactor the dashboard across multiple services')
      await app.press('Suggest')
      await app.press('Add budget')
      await app.enter('Codex remaining (%)', '43')
    } else {
      await app.press('Complex')
      await app.press('Includes UI')
    }
    await app.press('128k')
    await app.press('Preview team')
    assert.match(app.text(), /Architect.*Designer.*Builder.*Reviewer.*Verifier/)
    frames.push(previewFrame(app.container, 'planner-' + width, width))
  } finally {
    await app.close()
  }
}
if (process.env.CI === 'true') await checkPreviews(frames)
else console.log('Prepared four Team planner previews. Browser checks and PNG artifacts run in CI.')
