// Render Office's real card and model with a synthetic floor and a stand-in for Paseo's modal.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { checkPreviews, previewFrame } from './preview-browser.mjs'

const office = new URL('../office/', import.meta.url)
const load = createRequire(new URL('package.json', office))
const { JSDOM } = load('jsdom')
const { createElement: h } = load('react')
const { renderToStaticMarkup } = load('react-dom/server')
const native = load('react-native-web')
const code = load('esbuild').buildSync({
  stdin: { resolveDir: fileURLToPath(office), contents: `
    export { MatchdayCard } from './client/matchday-card'
    export { buildOfficeModel } from './shared/model'
    export { EMPTY_OFFICE } from './client/office-state'
    export { taskAttentionRows } from './client/task-attention'
  ` },
  bundle: true, write: false, packages: 'external', format: 'cjs', jsx: 'automatic',
}).outputFiles[0].text

const Modal = ({ title, open, children }) => open && h('section', {
  role: 'dialog', 'aria-label': title,
  style: { margin: '16px auto', padding: 24, boxSizing: 'border-box', width: '100%',
    maxWidth: 640, borderRadius: 16, background: '#14251F' },
}, children)
Modal.Content = ({ children }) => children
const Icon = ({ color, size }) => h('span', {
  'aria-hidden': true, style: { color, width: size, textAlign: 'center', fontSize: size + 4 },
}, '›')
const modules = {
  react: load('react'), 'react/jsx-runtime': load('react/jsx-runtime'), 'react-native': native,
  zod: load('zod'), '@getpaseo/plugin': load('@getpaseo/plugin'),
  '@getpaseo/plugin/client': load('@getpaseo/plugin/client'), '@getpaseo/plugin/client/ui': { Modal, Icon },
}
const module = {}
const now = Date.parse('2026-12-13T12:00:00Z')
runInNewContext(code, {
  module, Date: class extends Date { static now() { return now } },
  require(name) { assert.ok(Object.hasOwn(modules, name), name); return modules[name] },
})
const { MatchdayCard, buildOfficeModel, EMPTY_OFFICE, taskAttentionRows } = module.exports

const at = new Date(now - 12 * 60_000).toISOString()
const player = (id, title, extra) => ({
  id, title, workspaceId: 'field', parentAgentId: null, status: 'idle',
  provider: 'Codex', model: null, permissions: [], createdAt: at, ...extra,
})
const model = buildOfficeModel({
  ...EMPTY_OFFICE,
  workspaces: [{ id: 'field', name: 'Atlas', projectName: 'Studio' }],
  agents: [
    player('lead', 'Coordinate the release'),
    player('editor', 'Polish the mobile inbox', { parentAgentId: 'lead', status: 'running' }),
    player('review', 'Check the migration plan', { parentAgentId: 'lead', permissionSince: at,
      permissions: [{ id: 'request', kind: 'plan', title: 'HIDDEN_PLAN' }] }),
    player('docs', 'Write release notes'),
    player('tests', 'Test the reconnect flow', { status: 'running' }),
    player('sync', 'Sync translations', { status: 'error' }),
    player('research', 'Review telemetry'),
  ],
  boards: { lobby: [{ id: 'task', seq: 1, board: 'lobby', kind: 'task', author: 'user',
    text: 'HIDDEN_TASK', state: 'claimed', blocked: 'HIDDEN_REASON', claimedBy: 'docs', createdAt: at, updatedAt: at }] },
  doing: { editor: { key: 'edit', kind: 'edit', label: 'HIDDEN_FILE' },
    tests: { key: 'test', kind: 'test', result: 'passed' } },
})
const tasks = taskAttentionRows(model, now)
const frames = [320, 760].map(width => {
  const streamer = width === 320
  const html = renderToStaticMarkup(h(MatchdayCard, { open: true, model, tasks, streamer,
    onClose: assert.fail, onOpenSession: assert.fail }))
  const dom = new JSDOM(`<style>${native.StyleSheet.getSheet().textContent}</style><body><div style="background:#0D1916">${html}</div>`)
  try {
    const container = dom.window.document.body.firstElementChild
    assert.ok(container.querySelector('[role="dialog"][aria-label="Matchday"]'))
    assert.ok(container.querySelector('[aria-pressed="true"][aria-label="Squad, 7"]'))
    assert.doesNotMatch(html, /HIDDEN_/)
    assert.equal(html.includes('Atlas'), !streamer)
    for (const agent of model.agents.values()) assert.equal(html.includes(agent.title), !streamer)
    assert.match(container.textContent, /Waiting 12m.*Task blocked.*Session error.*Waiting on 2 sub-agents.*Tests passed/s)
    const frame = previewFrame(container, 'matchday-' + width, width)
    assert.deepEqual(frame.labels.slice(0, 5), ['Team sheet', 'Squad, 7', 'Action, 3', 'In play, 3', 'Bench, 1'])
    assert.deepEqual(frame.labels.slice(5).map(s => /^Open session #(\d+),/.exec(s)?.[1]),
      ['03', '04', '06', '01', '02', '05', '07'])
    return frame
  } finally {
    dom.window.close()
  }
})
if (process.env.CI === 'true') await checkPreviews(frames)
else console.log('Prepared two Matchday previews. Browser checks and PNG artifacts run in CI.')
