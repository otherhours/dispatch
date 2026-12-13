import assert from 'node:assert/strict'
import test from 'node:test'
import { act, mountPlanner } from './dispatch.host.mjs'
import { route } from '../orchestrator/server/router.ts'

const catalog = [{ provider: 'codex', status: 'ready', modes: [{ id: 'auto' }], models: [
  { id: 'gpt-6-sol', contextWindowMaxTokens: 128000 }, { id: 'gpt-6-astra', contextWindowMaxTokens: 128000 },
] }]
const team = input => route(input, [], catalog)
const reply = (_, input) => team(input)
const evidence = { evidence: [{ provider: 'codex', model: 'gpt-6-astra', role: 'Builder',
  firstPass: 15, reworked: 0, failed: 0, updatedAt: new Date().toISOString() }] }

async function start(t, options = {}) {
  const app = await mountPlanner({ reply, ...options })
  t.after(() => app.close())
  return app
}

test('a structured, Codex-only preview shows a staged lineup without copying or launching anything', async t => {
  const app = await start(t)
  await app.registry.command.onSelect({ openScreen: app.openScreen })
  assert.deepEqual(app.screens, ['team-planner'])
  assert.deepEqual(app.calls, [])
  await app.press('Complex')
  await app.press('Includes UI')
  await app.press('128k')
  await app.press('Preview team')
  assert.deepEqual(app.calls, [{ name: 'otherhours.preview', input: {
    intent: 'change', complexity: 'complex', ui: true, minContextTokens: 128000, codexOnly: true,
  } }])
  assert.match(app.text(), /Parallel.*Architect.*Designer.*Stage 2.*Builder.*Stage 3.*Reviewer.*Verifier/)
  assert.match(app.text(), /Backup/)
  assert.equal(app.copied.length, 0)
  assert.deepEqual(app.opened, [])
  await app.press('Copy routing request')
  assert.match(app.copied[0], /Ask before launching/)
  assert.doesNotMatch(app.copied[0], /gpt-6-|PRIVATE_|evidence/)
  await app.press('256k')
  assert.equal(app.control('Copy routing request'), undefined)
  await app.press('Preview team')
  assert.match(app.text(), /context too small/)
  await app.press('Answer')
  await app.press('Preview team')
  assert.doesNotMatch(app.text(), /Stage 1|gpt-6-|context too small/)
})

test('a malformed paste is rejected locally and valid Form data is shared only on explicit actions', async t => {
  const app = await start(t, { compact: true })
  await app.press('Add ratings')
  for (const invalid of ['not JSON', JSON.stringify({ ...evidence, prompt: 'PRIVATE_INPUT' })]) {
    await app.enter('Model ratings', invalid)
    assert.match(app.text(), /Invalid export/)
    await app.press('Preview team')
    assert.equal(app.calls.length, 0)
  }
  await app.enter('Model ratings', JSON.stringify(evidence))
  assert.equal(app.calls.length, 0)
  await app.press('Preview team')
  assert.deepEqual(app.calls[0].input.evidence, evidence.evidence)
  assert.match(app.text(), /15 ratings/)
  assert.match(app.text(), /rated outcomes changed/)
  assert.equal(app.copied.length, 0)
  await app.press('Copy request with ratings')
  assert.deepEqual(JSON.parse(app.copied[0].split('\n').at(-1)).evidence, evidence.evidence)
  await app.press('Remove ratings')
  assert.equal(app.control('Copy request with ratings'), undefined)
  await app.press('Preview team')
  assert.equal(Object.hasOwn(app.calls[1].input, 'evidence'), false)
  assert.doesNotMatch(app.text(), /15 ratings/)
})

test('a pending response cannot replace newer choices, expose a daemon exception or cross hosts', async t => {
  const pending = Promise.withResolvers()
  const app = await start(t, { reply(n, input) {
    if (n === 1) return pending.promise
    if (n === 2) throw new Error('PRIVATE_CATALOG')
    return team(input)
  } })
  await app.press('Preview team')
  await app.press('Plan')
  await act(async () => pending.resolve(team(app.calls[0].input)))
  assert.doesNotMatch(app.text(), /Builder/)
  await app.press('Preview team')
  assert.match(app.text(), /Could not read/)
  assert.doesNotMatch(app.text(), /PRIVATE_CATALOG/)
  await app.press('Preview team')
  assert.match(app.text(), /Architect/)
  await app.render('remote')
  assert.doesNotMatch(app.text(), /Architect|gpt-6/)
  assert.equal(app.calls.length, 3)
})
