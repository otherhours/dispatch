# Contributing

Use a focused branch and a merge request. Describe behavior, data flows and tests. Keep real chats, configuration, credentials and personal media out of commits. Use synthetic fixtures.

## Dispatch

Use Node 22.18 or later in the Node 22 line, Git, npm and zip. Run from the repository root.

~~~sh
npm ci --prefix dispatch --ignore-scripts
npm ci --prefix client-tests --ignore-scripts
(cd dispatch && npm run build:collector && npm run check && npm test)
(cd dispatch && node --import tsx scripts/otherhours.test.ts)
(cd dispatch && node --import tsx --test scripts/goals.test.mjs scripts/suite.test.mjs ../.ci/form-routing.test.mjs)
client-tests/node_modules/.bin/tsc -p .ci/tsconfig.plugins.json
node --experimental-strip-types --test .ci/dispatch.test.mjs .ci/planner.test.mjs .ci/workflow.test.mjs .ci/suite.test.mjs
node --test review/*.test.mjs raycast/*.test.mjs .ci/security.test.mjs
node .ci/security.mjs plugins
~~~

The plugin entry points register the host inbox and optional modules. Keep runtime code inside Dispatch's client, server and shared folders. Avoid work at import time. Disabling a module must prevent background work and registration of its RPC methods. Never send task descriptions or raw logs into a routing preview. The host snapshots methods at startup. Verify the settings envelope, registration order and cleanup when changing SDK versions.

Keep the adapted modules' upstream records in [bots](bots/), [usage](usage/) and [polish](polish/). Preserve licenses and record upstream changes in the affected UPSTREAM.json. The collector bundle and embedded script must match a clean rebuild.

## Plugin versions

GitLab squashes each MR into one commit using its title. Write a Conventional Commit title. Use `feat(dispatch): add inbox filters` for a minor release, `fix(theme): improve contrast` or `perf: speed up loading` for a patch, and `feat!: replace the settings format` for a major release. Use `docs`, `test`, `chore`, `style`, `refactor`, `build`, `ci` or `revert` for non-runtime work. For a runtime revert, use `fix` or mark a breaking change. Avoid skip directives.

On a feature branch with current tags and `origin/main`, use Node 26.13+ for the release tooling. Run the following from the repository root, substituting your MR title.

~~~sh
npm ci --prefix release --ignore-scripts
npm run prepare-release --prefix release -- 'feat(dispatch): add inbox filters'
~~~

Review and commit the generated package and lockfile versions with your work. The command also updates the bundled version in `dispatch/shared/version.ts` and drafts a Dispatch changelog entry. Check it before committing. If you change the title, rerun the command and rerun the MR pipeline. CI verifies the proposed versions. The title applies to every plugin whose client, server, shared code, entry points, manifest or npm files change. Split unrelated changes when they need different bumps. Tests and docs alone do not publish a plugin.

The release job uses semantic-release core for commit analysis and notes. Each plugin starts at its package version in `acb70da` until it has a matching tag. The highest change since its latest reachable tag wins. The package versions are independent of Paseo compatibility requirements and historical collection tags.

## Checks and releases

The [shared pipeline](.gitlab-ci.yml) tests changed folders and runs the [security checks](SECURITY.md#pipeline-checks). Shared CI changes and release tags run the full suite. Install checks use a disposable daemon. They test Dispatch defaults, enable all modules through Paseo settings, reload and verify all three plugins together before removal. Contributors should use their own fork pipelines.

The Chat Polish job uses its pinned browser to check synthetic React Native Web previews at phone and desktop widths. PNG artifacts expire in three days. Test on an actual Paseo host before releasing. The shared client tests use jsdom. The development dependency overrides keep middleware and the fetch fallback compatible with the supported Node runtime. Recheck overrides on upgrades. Keep Raycast entry points executable.

Keep main protected and fast-forward only. After a merge, the protected main push pipeline runs the full tag checks, then serializes publication. GitLab creates a release and protected tag at the tested commit through the Releases API using the job token. No npm publish, persistent token or push to main is needed. Keep `dispatch-v*`, `polish-v*` and `theme-v*` restricted to Maintainers. A newer main pipeline takes over pending changes. Retrying the job fetches the tags again and skips already tagged versions. Verify the release and installation from the resulting tag.
