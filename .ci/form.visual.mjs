// Usage's real Form and query hooks, the shared React Native Web renderer, synthetic RPCs only.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { checkPreviews, previewFrame } from './preview-browser.mjs'

const load = createRequire(new URL('../client-tests/package.json', import.meta.url))
const { JSDOM } = load('jsdom')
const { window } = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true })
window.ResizeObserver ??= class { observe() {} unobserve() {} }
const { document, HTMLElement, Node, ShadowRoot, requestAnimationFrame, cancelAnimationFrame } = window
Object.assign(globalThis, { window, document, HTMLElement, Node, ShadowRoot, requestAnimationFrame,
  cancelAnimationFrame, IS_REACT_ACT_ENVIRONMENT: true })
const { act, createElement: h } = load('react')
const { createRoot } = load('react-dom/client')
const code = load('esbuild').buildSync({
  stdin: { resolveDir: fileURLToPath(new URL('../dispatch/', import.meta.url)), contents: `
    export { FormScreen } from './client/usage/form'
    export { rateAgentCommand } from './client/usage/form-route'
    export { QueryClient, QueryClientProvider } from '@tanstack/react-query'` },
  external: ['react', 'react-native', '@getpaseo/plugin/client'],
  bundle: true, write: false, format: 'cjs', jsx: 'automatic',
}).outputFiles[0].text

const colors = {
  surface0: '#0D1916', surface1: '#14251F', surface2: '#1D312A', border: '#3A5449',
  foreground: '#F5F3E9', foregroundMuted: '#B5C9BE', accent: '#F0CB78', accentForeground: '#0D1916',
  statusSuccess: '#79D6A9', statusWarning: '#F0CB78', statusDanger: '#FF978C',
}
const now = Date.parse('2026-12-13T16:00:00Z')
const models = [
  { agent: 'codex', model: 'gpt-6-astra', totalTokens: 465000, costUsd: 15.8, costSource: 'reported' },
  { agent: 'codex', model: 'gpt-6-sol', totalTokens: 340000, costUsd: 8.6, costSource: 'estimated' },
  { agent: 'agy', model: 'gemini-pro', totalTokens: 199000, costUsd: 0, costSource: 'unpriced' },
]
function group(provider, model, role, first, reworked, failed) {
  return [first, reworked, failed].flatMap((count, i) => Array.from({ length: count }, () => ({
    provider, model, role, id: randomUUID(), at: now - 60_000, outcome: ['firstPass', 'reworked', 'failed'][i],
  })))
}

const frames = []
for (const width of [390, 1200]) {
  const copied = [], errors = []
  const form = { now, revision: randomUUID(), ratings: [
    ...group('codex', 'gpt-6-astra', 'Builder', 7, 2, 1), ...group('codex', 'gpt-6-sol', 'Builder', 4, 1, 1),
    ...group('antigravity', 'gemini-pro', 'Reviewer', 3, 1, 0),
  ] }
  const useRpc = rpc => async input => {
    const request = rpc.input.parse(input)
    if (rpc.name === 'usage.prefs.get') return { language: 'en' }
    if (rpc.name === 'usage.form.models') return rpc.output.parse({ scanning: false, models })
    if (rpc.name === 'usage.form.get') return rpc.output.parse(form)
    assert.equal(rpc.name, 'usage.form.change')
    assert.equal(request.action, 'record')
    assert.equal(request.revision, form.revision)
    form.ratings.unshift({ ...request.result, id: randomUUID(), at: now })
    form.revision = randomUUID()
    return rpc.output.parse({ saved: true, form })
  }
  const modules = {
    react: load('react'), 'react/jsx-runtime': load('react/jsx-runtime'), 'react-native': load('react-native-web'),
    '@getpaseo/plugin/client': { useRpc },
    '@getpaseo/plugin/client/ui': { copyText: async text => copied.push(text),
      useToast: () => ({ show() {}, error: message => errors.push(message) }) },
  }
  const module = {}
  runInNewContext(code, { module, window, document, navigator: window.navigator, AbortController, queueMicrotask,
    setTimeout, clearTimeout, setInterval, clearInterval,
    require(name) { assert.ok(Object.hasOwn(modules, name), name); return modules[name] } })
  const { FormScreen, QueryClient, QueryClientProvider, rateAgentCommand } = module.exports
  const client = new QueryClient()
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const button = name => container.querySelector('[aria-label="' + name + '"]')
  const press = async name => act(async () => { assert.ok(button(name), name); button(name).click() })
  async function waitFor(test) {
    for (let i = 0; !test() && i < 200; i++) await act(() => new Promise(resolve => setTimeout(resolve, 5)))
    assert.ok(test(), errors.join(', ') || container.textContent)
  }
  try {
    const props = { host: { id: 'demo', label: 'Demo · Synthetic ratings' }, theme: { colors }, layout: { compact: width < 700, platform: 'web' } }
    rateAgentCommand().onSelect({ agent: { provider: 'codex', model: 'gpt-6-astra', id: 'PRIVATE_AGENT' },
      openScreen({ params }) { props.params = params } })
    await act(async () => root.render(h(QueryClientProvider, { client }, h(FormScreen, props))))
    await waitFor(() => button('Builder') && container.textContent.includes('$15.8 reported'))
    assert.equal(container.querySelector('input').value, 'gpt-6-astra')
    await press('Builder')
    assert.equal(button('Save result').getAttribute('aria-disabled'), 'true')
    await press('First pass')
    frames.push(previewFrame(container, 'form-record-' + width, width))
    await press('Save result')
    await waitFor(() => container.textContent.includes('11 rated · 72.7% first pass'))
    assert.ok(!container.textContent.includes('gemini-pro'))
    await press('All roles')
    assert.match(container.textContent, /21 rated.*90.9% accepted.*gemini-pro.*Small sample/)
    if (props.layout.compact) await press('Builder') // Export must still include every eligible role.
    frames.push(previewFrame(container, 'form-compare-' + width, width))
    await press('Export')
    assert.equal(copied.length, 0)
    await press('Copy for Orchestrator')
    assert.doesNotMatch(copied[0], /PRIVATE_AGENT|totalTokens|costUsd|revision/)
    const rows = JSON.parse(copied[0]).evidence
    assert.equal(rows.length, 3)
    assert.deepEqual(rows[0], { provider: 'codex', model: 'gpt-6-astra', role: 'Builder',
      firstPass: 8, reworked: 2, failed: 1, updatedAt: new Date(now).toISOString() })
    form.revision = randomUUID()
    form.ratings = []
    await press('Refresh')
    await waitFor(() => container.textContent.includes('Ratings changed'))
    assert.ok(!button('Copy for Orchestrator'))
    await press('Export')
    assert.match(container.textContent, /Record a Codex or Antigravity result/)
    assert.equal(copied.length, 1)
    assert.deepEqual(errors, [])
  } finally {
    await act(async () => root.unmount())
    client.clear()
    container.remove()
  }
}
window.close()
if (process.env.CI === 'true') await checkPreviews(frames)
else console.log('Form interactions passed. Four browser layout checks and PNG previews run in CI.')
