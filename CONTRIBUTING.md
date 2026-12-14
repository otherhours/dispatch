# Contributing

Use a focused branch and a merge request. Describe behavior, data flows and tests. Keep real chats, configuration, credentials and personal media out of commits. Use synthetic fixtures.

## Dispatch

Use Node 22.18 or later in the Node 22 line, Git, npm and zip. Run from the repository root.

~~~sh
npm ci --prefix dispatch --ignore-scripts
npm ci --prefix client-tests --ignore-scripts
(cd dispatch && npm run build:collector && npm run check && npm test)
(cd dispatch && node --import tsx scripts/otherhours.test.ts)
(cd dispatch && node --import tsx --test scripts/suite.test.mjs ../.ci/form-routing.test.mjs)
client-tests/node_modules/.bin/tsc -p .ci/tsconfig.plugins.json
node --experimental-strip-types --test .ci/dispatch.test.mjs .ci/planner.test.mjs .ci/workflow.test.mjs .ci/suite.test.mjs
node --test review/*.test.mjs raycast/*.test.mjs .ci/security.test.mjs
node .ci/security.mjs plugins
~~~

The plugin entry points register the host inbox and optional modules. Keep runtime code inside Dispatch's client, server and shared folders. Avoid work at import time. Disabling a module must prevent background work and registration of its RPC methods. Never send task descriptions or raw logs into a routing preview. The host snapshots methods at startup. Verify the settings envelope, registration order and cleanup when changing SDK versions.

Keep the adapted modules' upstream records in [bots](bots/), [usage](usage/) and [polish](polish/). Preserve licenses and record upstream changes in the affected UPSTREAM.json. The collector bundle and embedded script must match a clean rebuild.

## Checks and releases

The [shared pipeline](.gitlab-ci.yml) tests changed folders and runs the [security checks](SECURITY.md#pipeline-checks). Shared CI changes and release tags run the full suite. Install checks use a disposable daemon. They test Dispatch defaults, enable all modules through Paseo settings, reload and verify all three plugins together before removal. Contributors should use their own fork pipelines.

The Chat Polish job uses its pinned browser to check synthetic React Native Web previews at phone and desktop widths. PNG artifacts expire in three days. Test on an actual Paseo host before releasing. The shared client tests use jsdom. The development dependency overrides keep middleware and the fetch fallback compatible with the supported Node runtime. Recheck overrides on upgrades. Keep Raycast entry points executable.

Keep main protected. Release from a green main commit with a protected version tag and verify the tag pipeline. Update installation examples and test the documented upgrade and rollback steps before publishing.
