// Static React Native Web previews only. No app scripts, network or user profile.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { headlessShell } from '../polish/server/headless-shell.ts'
import { launch } from '../polish/server/page-check.ts'

const controls = '[role="button"], [role="heading"]'
const output = new URL('../previews/', import.meta.url)

export function previewFrame(container, name, width) {
  assert.match(name, /^[a-z0-9-]+$/)
  assert.ok(!container.querySelector('script, iframe, object, embed, link'))
  const labels = [...container.querySelectorAll(controls)].map(e => e.getAttribute('aria-label') || e.textContent)
  assert.ok(labels.length, 'No headings or controls to verify')
  // RNW inserts CSS rules into the stylesheet, which outerHTML alone would omit.
  const styles = [...container.ownerDocument.styleSheets].flatMap(s => [...s.cssRules].map(r => r.cssText))
  const html = `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <style>html,body,body>div{height:100%;margin:0}body>div{display:flex;flex-direction:column}
    ${styles.join('\n')}</style><body>${container.outerHTML}</body>`
  return { name, html, labels, width }
}

export async function checkPreviews(frames) {
  const executable = headlessShell()
  assert.ok(executable, 'Install the pinned Chat Polish headless shell before checking layouts')
  const profile = await mkdtemp(join(tmpdir(), 'paseo-preview-'))
  const { child, send } = launch(executable, profile)
  const timeout = setTimeout(() => child.kill(), 30_000)
  const problems = []
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const page = (method, params) => send(method, params, sessionId)
    await page('Emulation.setScriptExecutionDisabled', { value: true })
    await page('Network.enable')
    await page('Network.setBlockedURLs', { urls: ['*'] })
    const { frameTree } = await page('Page.getFrameTree')
    for (const { name, html, labels, width } of frames) {
      const resize = height => page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      await resize(900)
      await page('Page.setDocumentContent', { frameId: frameTree.frame.id, html })
      const { root } = await page('DOM.getDocument')
      const { nodeIds } = await page('DOM.querySelectorAll', { nodeId: root.nodeId, selector: controls })
      assert.equal(nodeIds.length, labels.length, name)
      const { cssContentSize } = await page('Page.getLayoutMetrics')
      if (cssContentSize.width > width + 1) problems.push(name + ': page overflows')
      const boxes = []
      for (const [index, nodeId] of nodeIds.entries()) {
        const label = labels[index]
        const { model } = await page('DOM.getBoxModel', { nodeId })
        const [left, top, right, , , bottom] = model.border
        if (left < -1 || right > width + 1 || top < -1 || right <= left || bottom <= top) {
          problems.push(name + ': empty or out of bounds: ' + label)
        }
        for (const other of boxes) {
          if (Math.min(right, other.right) - Math.max(left, other.left) > 1 &&
              Math.min(bottom, other.bottom) - Math.max(top, other.top) > 1) {
            problems.push(name + ': ' + label + ' overlaps ' + other.label)
          }
        }
        boxes.push({ left, top, right, bottom, label })
      }
      if (process.env.CI === 'true') {
        // Expand the scroll view after measuring so the PNG includes the last action.
        const height = Math.max(900, ...boxes.map(box => Math.ceil(box.bottom) + 80))
        await resize(Math.min(4096, height))
        const { data } = await page('Page.captureScreenshot', { format: 'png' })
        await mkdir(output, { recursive: true })
        await writeFile(new URL(name + '.png', output), Buffer.from(data, 'base64'))
      }
      console.log(name, boxes.length, 'headings and controls checked')
    }
    assert.deepEqual(problems, [])
  } finally {
    clearTimeout(timeout)
    child.kill()
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  }
}
