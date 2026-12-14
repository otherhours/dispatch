import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { analyze, notes, plan, publish, title } from './release.mjs'

const hash = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const env = { CI_PROJECT_PATH: 'otherhours/paseo-plugins', CI_COMMIT_REF_PROTECTED: 'true',
  CI_PIPELINE_SOURCE: 'push', CI_COMMIT_BRANCH: 'main', CI_DEFAULT_BRANCH: 'main',
  CI_JOB_TOKEN: 'fixture', CI_COMMIT_SHA: hash }
const release = {
  lastRelease: { version: '1.0.0', gitTag: 'dispatch-v1.0.0' },
  nextRelease: { version: '1.1.0', gitTag: 'dispatch-v1.1.0' },
  commits: [{ message: 'feat(dispatch): display version', hash }],
}

test('MR titles are Conventional Commits and draft prefixes do not affect the release', () => {
  assert.equal(title('Draft: feat(dispatch)!: replace settings'), 'feat(dispatch)!: replace settings')
  for (const value of ['add feature', 'feat:', 'test:  ', 'fix: skip [skip release]', 'fix: x [ci skip]']) {
    assert.throws(() => title(value))
  }
})

test('the highest applicable change wins, including breaking punctuation', async () => {
  const bump = (...messages) => analyze(messages.map(message => ({ message: title(message) })))
  assert.ok(!await bump('docs: example', 'test: add coverage', 'ci: update checks'))
  assert.equal(await bump('fix: retry'), 'patch')
  assert.equal(await bump('perf(theme): speed up loading'), 'patch')
  assert.equal(await bump('fix: retry', 'feat: search'), 'minor')
  assert.equal(await bump('feat: search', 'fix(api)!: change data format'), 'major')
  assert.equal(await bump('feat!: replace settings'), 'major')
})

test('the initial revision needs no release and keeps independent package versions', async () => {
  const initial = 'acb70dac2b4543b5c17c70aad19e2903f9463a30'
  for (const [folder, version] of [['dispatch', '1.0.0'], ['polish', '0.21.0'], ['theme', '1.0.0']]) {
    const result = await plan(folder, initial)
    assert.equal(result.nextRelease.version, version)
    assert.deepEqual(result.commits, [])
  }
})

test('only a protected main push can publish and empty plans make no requests', async () => {
  const request = () => assert.fail('unexpected release request')
  for (const change of [{ CI_COMMIT_REF_PROTECTED: 'false' }, { CI_PIPELINE_SOURCE: 'merge_request_event' },
    { CI_PROJECT_PATH: 'elsewhere/fork' }, { CI_COMMIT_SHA: 'stale' }, { CI_COMMIT_BRANCH: 'feature' }]) {
    await assert.rejects(publish([release], { ...env, ...change }, request), /protected main/)
  }
  await publish([{ commits: [] }], env, request)
})

test('GitLab receives the tested SHA, namespaced tag and generated notes, with no branch write', async () => {
  assert.match(await notes(release), /display version/)
  let calls = 0
  await publish([release], env, async (url, options) => {
    calls++
    assert.equal(url, 'https://gitlab.com/api/v4/projects/90260898/releases')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers['JOB-TOKEN'], env.CI_JOB_TOKEN)
    const body = JSON.parse(options.body)
    assert.equal(body.ref, hash)
    assert.equal(body.tag_name, 'dispatch-v1.1.0')
    assert.match(body.description, /display version/)
    return Response.json({ commit: { id: hash } })
  })
  assert.equal(calls, 1)
  await assert.rejects(publish([release], env, async () => new Response(null, { status: 403 })), /403/)
})
