import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHostClient } from '@getpaseo/client/node'

// Only installed in install-check.py's disposable host. No paired user sessions.
const { PASEO_HOME: home, PASEO_LISTEN: endpoint } = process.env
assert.ok(home && home === join(process.cwd(), '.paseo') && process.env.PASEO_RELAY_ENABLED === 'false')
assert.match(endpoint, /^127\.0\.0\.1:\d+$/)
const client = createHostClient(endpoint, {
  clientId: randomUUID(), clientType: 'cli', appVersion: '0.20.3', connectTimeoutMs: 8000,
  reconnect: { enabled: false },
  localCredential: async () => (await readFile(join(home, 'local-credential'), 'utf8').catch(() => '')).trim() || undefined,
})
const rpc = (name, input = {}) => client.invokePluginRpc('otherhours-dispatch', name, input)
try {
  await client.connect()
  const state = await rpc('dispatch.modules')
  assert.equal(state.issue, null)
  assert.deepEqual(state.conflicts, [])
  const all = { planner: true, composer: true, gitlab: true, usage: true, bots: true }
  if (process.argv[2] === 'save') {
    assert.deepEqual(state.active, { ...all, bots: false, usage: false })
    const current = await rpc('settings.modules.read')
    assert.equal(current.status, 'ready')
    const result = await rpc('settings.modules.write', { revision: current.revision, values: all })
    assert.equal(result.status, 'saved')
    assert.equal((await rpc('dispatch.modules')).active.bots, false)
    console.log('Verified optional modules start off and settings save without starting services')
  } else {
    assert.equal(process.argv[2], 'verify')
    assert.deepEqual(state.active, all)
    assert.equal((await rpc('settings.approvals.read')).values.autoExtractMemories, false)
    assert.deepEqual((await rpc('dispatch.ratings')).evidence, [])
    assert.deepEqual((await rpc('dispatch.snapshot')).projects, [])
    console.log('Verified Dispatch with all modules after reload and no automatic extraction')
  }
} finally {
  await client.close()
}
