import assert from 'node:assert/strict'
import { mountDispatch } from './dispatch.host.mjs'
import { checkPreviews, previewFrame } from './preview-browser.mjs'

const agents = [
  { id: 'a', project: 'Atlas', branch: 'fix/reconnect', provider: 'Codex', model: 'GPT-5.4',
    status: 'idle', attentionReason: 'permission', diffStat: { additions: 83, deletions: 29 } },
  { id: 'b', project: 'Field notes', branch: 'feat/sync', provider: 'Claude', model: 'Sonnet',
    diffStat: { additions: 158, deletions: 52 } },
]
const checkedAt = '2026-12-13T16:32:00.000Z'
const items = [
  { iid: 42, title: 'Keep the active session after a reconnect', source: 'fix/reconnect', pipeline: 'failed' },
  { iid: 46, title: 'Add keyboard shortcuts to the command menu', source: 'feat/shortcuts', pipeline: 'success' },
].map(mr => ({
  ...mr, target: 'main', sameProject: true, sha: 'a'.repeat(40), updatedAt: checkedAt, draft: false, conflict: false,
  mergeStatus: 'mergeable', pipelineId: 800 + mr.iid,
}))
const projects = [{ project: 'workshop/atlas', issue: null, truncated: false, items }]
const light = { colors: {
  surface0: '#FBFAF5', surface1: '#FFFFFF', surface2: '#ECF1EA', border: '#C4D0C6',
  foreground: '#152E25', foregroundMuted: '#435C51', accent: '#12513B', accentForeground: '#FFFFFF',
  statusSuccess: '#186044', statusWarning: '#805813', statusDanger: '#B53A32',
} }

// Hand-drawn stand-ins keep the host's icon sizes without shipping its assets.
const glyphs = {
  RadioTower: 'M12 8a1.5 1.5 0 1 1 0 .1M12 11l-4 10m4-10 4 10m-6-4h4M8 4Q3 8 8 13M16 4q5 4 0 9M5 2q-8 6 0 13M19 2q8 6 0 13',
  ClipboardList: 'M8 5H5v16h14V5h-3M9 3h6v4H9zM9 11h.2m3 0h3M9 16h.2m3 0h3',
  Layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  CircleAlert: 'M12 2a10 10 0 1 0 .01 0M12 7v6m0 4v.1',
  ListChecks: 'M3 7l2 2 3-4M3 16l2 2 3-4M12 7h9M12 16h9',
  Activity: 'M2 12h5l3-9 4 18 3-9h5',
  Bot: 'M4 8h16v12H4zM12 8V3h-2M9 13v2m6 0v-2M2 12v4m20 0v-4',
  GitPullRequest: 'M5 8a2.5 2.5 0 1 0 .01 0M5 8v8m0 0a2.5 2.5 0 1 0 .01 0M19 16a2.5 2.5 0 1 0 .01 0M19 16v-6q0-4-4-4h-3m3-3-3 3 3 3',
  RefreshCw: 'M21 4v6h-6M3 20v-6h6M21 10A9 9 0 0 0 4 8M3 14a9 9 0 0 0 17 2',
  ArrowUpRight: 'M5 19 19 5M6 5h13v13',
  Copy: 'M8 8h13v13H8zM4 16H3V3h13v1',
  Workflow: 'M3 3h7v7H3zM14 14h7v7h-7zM6 10v5q0 3 3 3h5',
}

const frames = []
for (const width of [320, 390, 768, 1300]) {
  const dark = width === 320 || width === 1300
  const app = await mountDispatch({
    agents, compact: width < 740, theme: dark ? undefined : light, reply: (_, input, name) => name === 'dispatch.snapshot'
      ? { checkedAt, projects }
      : { issue: null, truncated: false, jobs: [{ id: 7001, stage: 'test', name: 'client-tests', allowed: false }] },
  })
  try {
    await app.press('Check GitLab')
    if (dark) {
      await app.press('Investigate CI for workshop/atlas!42')
      assert.ok(app.control('Open job 7001 for workshop/atlas!42'))
    }
    assert.ok(app.control('Open agent 1') && app.control('Open workshop/atlas!42'), 'Expected populated sections')
    for (const icon of app.container.querySelectorAll('[data-icon]')) {
      icon.style.display = 'flex'
      icon.style.flexShrink = '0'
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('viewBox', '0 0 24 24')
      svg.style.cssText = 'width:100%;height:100%;stroke:currentColor;fill:none;stroke-linejoin:round;stroke-linecap:round;stroke-width:2'
      const path = document.createElementNS(svg.namespaceURI, 'path')
      path.setAttribute('d', glyphs[icon.dataset.icon] ?? '')
      svg.append(path)
      icon.append(svg)
    }
    frames.push(previewFrame(app.container, `dispatch-${width}-${dark ? 'dark' : 'light'}`, width))
  } finally {
    await app.close()
  }
}

if (process.env.CI === 'true') await checkPreviews(frames)
else console.log('Prepared four Dispatch previews. Browser checks and PNG artifacts run in CI.')
