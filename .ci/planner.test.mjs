import assert from 'node:assert/strict'
import test from 'node:test'
import { act, mountPlanner } from './dispatch.host.mjs'
import { route } from '../dispatch/server/orchestrator/router.ts'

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

test('negative ratings explain the displaced model and display the exact chosen ID separately', async t => {
  const app = await start(t)
  assert.equal(app.control('Codex only').getAttribute('aria-pressed'), 'true')
  await app.press('Add ratings')
  await app.enter('Model ratings', JSON.stringify({ evidence: [
    { ...evidence.evidence[0], model: 'gpt-6-sol', firstPass: 0, failed: 15 },
  ] }))
  await app.press('Preview team')
  assert.equal(app.control('Model ID gpt-6-astra').textContent, 'gpt-6-astra')
  assert.match(app.text(), /Previous choice · 15 ratings · 0 first pass · 0 reworked · 15 failed/)
})

test('provider prefixes are split only once for nested model IDs', async t => {
  const nested = 'local/family/model'
  const models = [{ ...catalog[0], models: [{ id: nested, isDefault: true }] }]
  const app = await start(t, { reply: (_, input) => route(input, [], models) })
  await app.press('Preview team')
  assert.equal(app.control('Model ID ' + nested).textContent, nested)
})

const suggestions = [
  { id: 'build', model: 'gpt-6-sol', reason: 'saved model' },
  { id: 'plan', model: 'gpt-6-astra', reason: 'role and complexity preference' },
]

function draft(fields = {}) {
  const applied = []
  const composer = {
    context: 'draft', agent: { provider: 'codex', model: 'gpt-6-sol' },
    get prompt() { throw new Error('Never read the draft') },
    async setModel(model) { applied.push(model) }, ...fields,
  }
  return { composer, applied }
}

test('Model for task searches locally, and only an explicit choice applies an eligible model', async t => {
  const { composer, applied } = draft()
  const app = await start(t, { composer, reply: () => ({ suggestions }) })
  assert.deepEqual(app.calls, [])
  const menu = app.menu()
  assert.equal(menu.title, 'Model for task')
  const all = await menu.search({ query: '' })
  const [planning] = await menu.search({ query: 'plan astra' })
  assert.match(all[0].description, /Current model/)
  assert.match(planning.label, /Plan.*gpt-6-astra/)
  assert.deepEqual(app.calls, [{ name: 'otherhours.suggestions', input: {} }])
  assert.deepEqual(applied, [])
  await menu.onSelect({ item: all[0] })
  assert.deepEqual(applied, [])
  await assert.rejects(menu.onSelect({ item: { id: 'plan/unknown' } }), /changed/)
  await menu.onSelect({ item: planning })
  assert.deepEqual(applied, ['gpt-6-astra'])
  assert.deepEqual(app.copied, [])
  assert.deepEqual(app.opened, [])
})

test('an active session, different provider, switched host or changed model cannot receive the old selection', async t => {
  const { composer, applied } = draft({ context: 'new-workspace' })
  const app = await start(t, { composer, reply: () => ({ suggestions }) })
  const menu = app.menu()
  const items = await menu.search({ query: 'plan' })
  const select = () => menu.onSelect({ item: items[0] })
  composer.agent.model = 'gpt-6-luna'
  await assert.rejects(select(), /changed/)
  composer.agent.model = 'gpt-6-sol'
  await app.render('remote')
  await assert.rejects(select(), /changed/)
  composer.context = 'agent'
  await app.render('remote')
  assert.equal(app.menu(), undefined)
  composer.context = 'draft'
  composer.agent.provider = 'antigravity'
  await app.render('remote')
  assert.equal(app.menu(), undefined)
  assert.deepEqual(applied, [])
})

test('model menu failures can be retried without exposing host errors or changing other settings', async t => {
  const { composer } = draft({ async setModel() { throw new Error('PRIVATE_PROVIDER') } })
  const app = await start(t, { composer, reply: n => {
    if (n === 1) throw new Error('PRIVATE_SERVER')
    return { suggestions: n === 2 ? [] : suggestions }
  } })
  const menu = app.menu()
  await assert.rejects(menu.search({ query: '' }), e => /Cannot load/.test(e.message) && !e.message.includes('PRIVATE'))
  await assert.rejects(menu.search({ query: '' }), /No eligible models/)
  const [item] = await menu.search({ query: 'plan' })
  await assert.rejects(menu.onSelect({ item }), e => /could not apply/.test(e.message) && !e.message.includes('PRIVATE'))
})

test('descriptions never leave the planner and editing options invalidates the preview', async t => {
  const app = await start(t, { compact: true })
  await app.press('Describe task')
  await app.enter('Task description', 'Refactor the PRIVATE_TASK dashboard across multiple packages')
  await app.press('Suggest')
  for (const label of ['Change', 'Complex', 'Includes UI']) {
    assert.equal(app.control(label).getAttribute('aria-pressed'), 'true', label)
  }
  assert.deepEqual(app.calls, [])
  await app.press('Preview team')
  assert.match(app.text(), /Architect.*Designer.*Builder.*Reviewer.*Verifier/)
  await app.press('Copy routing request')
  assert.doesNotMatch(JSON.stringify([app.calls, app.copied]), /PRIVATE_TASK|multiple packages/i)
  await app.press('Review')
  assert.equal(app.control('Copy routing request'), undefined)
  await app.render('other-host')
  assert.equal(app.control('Task description'), undefined)
  assert.equal(app.control('Review').getAttribute('aria-pressed'), 'false')
})

test('manual limits stay local until preview, exclude exhausted providers and reset on host changes', async t => {
  const app = await start(t)
  await app.press('Add budget')
  assert.equal(app.control('Antigravity remaining (%)'), undefined)
  await app.enter('Codex remaining (%)', '101')
  await app.press('Preview team')
  assert.deepEqual(app.calls, [])
  await app.enter('Codex remaining (%)', '0')
  assert.equal(app.calls.length, 0)
  await app.press('Preview team')
  const { limits } = app.calls[0].input
  assert.equal(limits.length, 1)
  assert.equal(limits[0].provider, 'codex')
  assert.equal(limits[0].remainingPct, 0)
  assert.ok(Number.isFinite(Date.parse(limits[0].fetchedAt)))
  assert.match(app.text(), /quota exhausted/)
  assert.equal(app.copied.length, 0)
  await app.press('Codex only')
  await app.enter('Antigravity remaining (%)', '38')
  await app.enter('Codex remaining (%)', '52')
  await app.press('Preview team')
  assert.deepEqual(app.calls.at(-1).input.limits.map(l => l.remainingPct), [52, 38])
  await app.press('Copy routing request')
  assert.deepEqual(JSON.parse(app.copied[0].split('\n').at(-1)).limits, app.calls.at(-1).input.limits)
  await app.press('Codex only')
  assert.equal(app.control('Copy routing request'), undefined)
  await app.press('Preview team')
  assert.deepEqual(app.calls.at(-1).input.limits.map(l => l.provider), ['codex'])
  await app.render('remote')
  assert.equal(app.control('Codex remaining (%)'), undefined)
  await app.press('Preview team')
  assert.equal(app.calls.at(-1).input.limits, undefined)
})
