// Exercise the actual client bundle with the shared test dependencies. Nothing is
// installed into the Dispatch folder and no real daemon or credentials are used.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

const load = createRequire(new URL('../client-tests/package.json', import.meta.url))
const local = createRequire(new URL('../dispatch/package.json', import.meta.url))
const { JSDOM } = load('jsdom')
const { window } = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true })
// jsdom has no layout engine. Exercise both widths through Paseo's compact flag.
window.ResizeObserver ??= class { observe() {} unobserve() {} }
Object.assign(globalThis, {
  window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, ShadowRoot: window.ShadowRoot,
  requestAnimationFrame: window.requestAnimationFrame, cancelAnimationFrame: window.cancelAnimationFrame,
  IS_REACT_ACT_ENVIRONMENT: true,
})

const { act, createElement: h } = load('react')
export { act }
const { createRoot } = load('react-dom/client')
const { PluginClientStateProvider, PluginRpcProvider, createEntityRefs } = load('@getpaseo/plugin/client/host')
const native = load('react-native-web')
function bundle(folder) {
  return load('esbuild').buildSync({
    entryPoints: [fileURLToPath(new URL(folder === 'suite' ? '../dispatch/index.client.tsx' : '../dispatch/client/' + (folder === 'dispatch' ? 'inbox.tsx' : folder + '/index.tsx'), import.meta.url))],
    bundle: true, write: false, external: ['react', 'react-native', '@getpaseo/plugin', 'zod', '@jest/diff-sequences', 'yaml', '@getpaseo/protocol'], format: 'cjs', jsx: 'automatic',
  }).outputFiles[0].text
}
const dispatch = bundle('dispatch')
let planner, tools, suite
export const mountSuite = options => mount(suite ??= bundle('suite'), options)

const colors = {
  surface0: '#0D1916', surface1: '#14251F', surface2: '#1D312A', border: '#3A5449',
  foreground: '#F5F3E9', foregroundMuted: '#B5C9BE', accent: '#F0CB78', accentForeground: '#0D1916',
  statusSuccess: '#79D6A9', statusWarning: '#F0CB78', statusDanger: '#FF978C',
}

export const mountDispatch = options => mount(dispatch, options)
export const mountPlanner = options => mount(planner ??= bundle('orchestrator'), options)

export const mountHandoff = options => mount(tools ??= bundle('tools'), options)

async function mount(code, { status, preferences, composer, agentId, agents = [], reply, compact = false, theme = { colors }, sidebar = false } = {}) {
  const copied = [], urls = [], opened = [], calls = [], toasts = [], screens = []
  const openScreen = ({ screenId }) => screens.push(screenId)
  const toast = { show: message => toasts.push(message), error: message => toasts.push(message) }
  let menu
  const modules = {
    react: load('react'), 'react/jsx-runtime': load('react/jsx-runtime'), 'react-native': native,
    zod: load('zod'), '@getpaseo/plugin': load('@getpaseo/plugin'),
    '@getpaseo/plugin/client': {
      ...load('@getpaseo/plugin/client'),
      useComposer: () => composer,
      ...(preferences && { useSettings: () => preferences }),
      async openExternalUrl(url) { urls.push(url) },
    },
    '@getpaseo/plugin/client/ui': {
      useToast: () => toast,
      Combobox: props => { menu = props; return null },
      SidebarRow: ({ label, onPress, trailing }) => h('button', { 'aria-label': label, onClick: onPress }, trailing),
      Icon: ({ name, color, size }) => h('span', { 'data-icon': name, style: { color, width: size, height: size } }),
      async copyText(text) { copied.push(text) },
    },
  }
  if (status) {
    modules['@getpaseo/plugin/client/react-native'] = { ...native, Icon: modules['@getpaseo/plugin/client/ui'].Icon }
    for (const name of ['@jest/diff-sequences', 'yaml', '@getpaseo/protocol/schedule/cron-expression']) modules[name] = local(name)

  }
  const module = {}
  runInNewContext(code, {
    module, URL, console, TextEncoder, TextDecoder, setTimeout, clearTimeout, setInterval, clearInterval,
    require(name) { assert.ok(Object.hasOwn(modules, name), name); return modules[name] },
  })
  const registry = {}
  const register = key => contribution => {
    const slot = status && contribution.id !== 'dispatch' ? key + ':' + (contribution.id || contribution.kind) : key
    assert.ok(!status || !registry[slot], 'Duplicate ' + slot)
    registry[slot] = contribution
    return () => { delete registry[slot] }
  }
  const dispose = module.exports.default({
    ...(status && {
      async rpc(contract) { assert.equal(contract.name, 'dispatch.modules'); return status },
      openSettings(id) { screens.push(id) }, openScreen,
      addSettingsScreen: register('settings'), addSidebarFooterItem: register('footer'),
      addTimelineRenderer: register('renderer'), addTimelineTransformer: register('transformer'),
      addAttachmentSource: register('attachment'), subscribe: () => Object.assign(() => {}, { ready: Promise.resolve() }),
      paseo: { hosts: { list: async () => ({ self: { serverId: 'desk' }, hosts: [] }) } },
    }),
    addAgentPanel: register('panel'), addComposerItem: register('composer'), addScreen: register('screen'), addCommandCenterItem: register('command'), addSidebarHeaderItem: register('sidebar'),
  })

  const refs = createEntityRefs()
  const listeners = new Set()
  let snapshot
  function populate(rows) {
    const workspaces = [], agents = []
    for (const { id, hostId = 'desk', project, branch = 'main', diffStat = null, ...fields } of rows) {
      const workspace = refs.workspace(hostId, 'ws-' + id)
      workspaces.push({
        ref: workspace, id: workspace.id, hostId, projectDisplayName: project, projectId: project, branch, diffStat,
        title: 'PRIVATE_WORKSPACE', directory: '/PRIVATE_PATH', projectRootPath: '/PRIVATE_PATH',
      })
      agents.push({
        id, hostId, ref: refs.agent(hostId, id), workspace, workspaceId: workspace.id,
        title: 'PRIVATE_PROMPT', cwd: '/PRIVATE_PATH', provider: 'codex', model: 'model-alpha',
        status: 'running', background: false, backgroundWork: { count: 0 },
        requiresAttention: Boolean(fields.attentionReason), attentionReason: null,
        lastActivityAt: new Date().toISOString(), ...fields,
      })
    }
    snapshot = { workspaces, agents, projects: [], terminals: [] }
    for (const update of listeners) update()
  }
  populate(agents)
  let activeHost
  const lookup = (entries, ref) => entries.find(item => typeof ref === 'string'
    ? item.hostId === activeHost && item.id === ref : item.ref === ref) ?? null
  const source = {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    getSnapshot: () => snapshot,
    getWorkspace: ref => lookup(snapshot.workspaces, ref),
    getAgent: ref => lookup(snapshot.agents, ref),
  }
  const invoke = async (name, input) => {
    calls.push({ name, input: structuredClone(input) })
    return reply(calls.length, structuredClone(input), name)
  }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const render = async (hostId, selected = agentId, panelId) => act(async () => {
    activeHost = hostId
    const props = { theme, layout: { platform: 'web', compact }, host: { id: hostId, label: hostId } }
    const panel = selected ? { workspaceId: 'ws-' + selected, params: { agentId: selected } } : { params: {} }
    const key = selected === '@settings' ? 'settings:modules' : selected ? (panelId ? 'panel:' + panelId : 'panel') : 'screen'
    const screen = h(registry[key].Component, {
      ...props, ...panel, navigation: { openAgent(input) { opened.push(structuredClone(input)) } },
    })
    const header = sidebar && h(registry.sidebar.Component, { ...props, openScreen, currentScreen: null })
    menu = undefined
    const picker = composer && h(registry.composer.Component, props)
    root.render(h(PluginClientStateProvider, { source }, h(PluginRpcProvider, { invoke }, header, screen, picker)))
  })
  const control = label => [...container.querySelectorAll('[aria-label]')].find(node => node.getAttribute('aria-label') === label)
  await render('desk')
  return {
    registry, container, copied, urls, opened, calls, toasts, render, control, screens, openScreen,
    menu: () => menu,
    text: () => container.textContent,
    update: async rows => act(async () => populate(rows)),
    async enter(label, text) {
      const input = control(label)
      assert.ok(input, `Missing field: ${label}`)
      const proto = input.tagName === 'INPUT' ? window.HTMLInputElement.prototype : window.HTMLTextAreaElement.prototype
      const setValue = Object.getOwnPropertyDescriptor(proto, 'value').set
      await act(async () => {
        setValue.call(input, text)
        input.dispatchEvent(new window.Event('input', { bubbles: true }))
      })
    },
    async press(label) {
      const button = control(label)
      assert.ok(button, `Missing control: ${label}`)
      await act(async () => button.click())
    },
    async close() {
      await act(async () => root.unmount())
      container.remove()
      dispose?.()
      assert.deepEqual(registry, {})
      assert.equal(listeners.size, 0)
    },
  }
}
