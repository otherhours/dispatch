// Run with Usage's locked tsx. Treat the clipboard JSON as the entire contract.
import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { exportEvidence, formSchema } from '../dispatch/shared/usage/form.ts'
import { route } from '../dispatch/server/orchestrator/router.ts'

const now = Date.parse('2026-10-01T12:00:00.000Z')
const task = { intent: 'change', complexity: 'standard' }
const catalog = [{ provider: 'codex', status: 'ready', modes: [{ id: 'auto' }],
  models: [{ id: 'gpt-6-sol' }, { id: 'gpt-6-astra' }] }]
function copy(count = 15, overrides = {}) {
  const { ratings } = formSchema.parse({ revision: randomUUID(), ratings: Array.from({ length: count }, (_, n) => ({
    id: randomUUID(), at: now - n * 60000, provider: 'codex', model: 'gpt-6-astra', role: 'Builder',
    outcome: 'firstPass', ...overrides,
  })) })
  return JSON.parse(JSON.stringify(exportEvidence(ratings, now)))
}
const choose = (transfer = {}, profiles = []) => route({ ...task, ...transfer }, profiles, catalog, now).stages[0][0].provider

test('manual Form export changes an eligible Builder selection, without transmitting individual ratings', () => {
  const transfer = copy()
  assert.deepEqual(transfer, { evidence: [{ provider: 'codex', model: 'gpt-6-astra', role: 'Builder',
    firstPass: 15, reworked: 0, failed: 0, updatedAt: new Date(now).toISOString() }] })
  assert.equal(choose(), 'codex/gpt-6-sol')
  assert.equal(choose(transfer), 'codex/gpt-6-astra')
  assert.equal(choose(transfer, [{ name: 'Builder', provider: 'codex', model: 'gpt-6-sol' }]), choose())
})

test('a different role, provider, unknown model, old results or a tiny sample cannot steer this choice', () => {
  for (const transfer of [copy(4), copy(12, { role: 'Reviewer' }), copy(15, { provider: 'claude' }),
    copy(15, { model: 'unavailable' }), copy(15, { at: now - 91 * 86400000 })]) {
    assert.equal(choose(transfer), choose())
  }
})
