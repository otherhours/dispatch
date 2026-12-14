# Contributing

Use one focused branch or fork and a merge request. Name the affected plugin in the title. Describe behavior, data flows and test results. Keep real chats, configuration, credentials and personal media out of commits. Use synthetic fixtures.

## Working on a plugin

Use Node 22.18 or newer in the Node 22 line. Run commands in the plugin directory. Follow its README and the shared [.gitlab-ci.yml](.gitlab-ci.yml) for additional system packages. Keep the manifest, runtime sources, license and any lockfile together. Use relative imports inside that folder. Preserve the original notices and record upstream changes in the affected UPSTREAM.json.

## Checks and releases

Merge requests run the checks for changed folders. Shared CI changes and release tags run the full plugin suite. Changes to plugin manifests, entry points, the installation check or Bots and Chat Polish package files also exercise real installs in an isolated Paseo daemon before merging. Every pipeline runs the [repository security checks](SECURITY.md#pipeline-checks). Contributors should use their own fork pipelines. Maintainers should inspect pipeline changes before running code on isolated hosted runners.

Keep main protected. Release from a green main commit with a protected version tag. Verify the tag pipeline installs and removes all seven plugins from their individual Git paths. Update the pinned installation examples when preparing the next version. Review dependency and image digest changes in a separate merge request.

### Plugin tooling

Bots, Chat Polish, Usage and the shared client tests use React Native for type checking. Paseo provides the running client. These packages do not run a standalone React Native development server. The `open` override is scoped to the development middleware. Its ESM export differs from the older debugger launcher's CommonJS interface, so review that override before enabling a standalone debugger.

Bots pins the HTML parser used by `html-to-text`. Run the mail and review preview tests with production dependencies as well as the full suite. The shared client tests use jsdom and React Native Web. In the test dependencies, the `fbjs` fetch fallback uses `node-fetch-native` so it can use the Node runtime's fetch implementation. Recheck these overrides when updating their parent packages.

## Cross-plugin checks

- From `usage/`, run `node --import tsx --test ../.ci/form-routing.test.mjs` to verify that an explicit Form export can influence routing while respecting a profile pin.
- Install the shared development dependencies with `npm ci --ignore-scripts` in `client-tests/`. From the repository root, run `node --experimental-strip-types --test .ci/dispatch.test.mjs .ci/planner.test.mjs .ci/workflow.test.mjs`. The mounted clients use a test host with synthetic data. The command `client-tests/node_modules/.bin/tsc -p .ci/tsconfig.plugins.json` checks Dispatch, Composer tools and Orchestrator with the same dependencies.
- The Chat Polish job uses the existing pinned browser and development packages from `client-tests/` and Usage to check control bounds at phone and desktop widths. See the temporary `previews/` PNG artifacts for the rendered examples. These are synthetic React Native Web frames with substitute icons. Test on an actual Paseo host before releasing.
- From the repository root, run `node --test review/*.test.mjs raycast/*.test.mjs` for the optional local tools. Tests use disposable repositories, a fake provider and a clipboard substitute. Keep the Raycast entry points executable.
