# Contributing

Use one focused branch or fork and a merge request. Name the affected plugin in the title. Describe behavior, data flows and test results. Keep real chats, configuration, credentials and personal media out of commits. Use synthetic fixtures.

## Working on a plugin

Use Node 22.18 or newer in the Node 22 line. Run commands in the plugin directory. Follow its README and the shared [.gitlab-ci.yml](.gitlab-ci.yml) for additional system packages. Keep the manifest, runtime sources, license and any lockfile together. Use relative imports inside that folder. Preserve the original notices and record upstream changes in the affected UPSTREAM.json.

## Checks and releases

Merge requests run the checks for changed folders. Shared CI changes and release tags run the full suite. Every pipeline runs the [repository security checks](SECURITY.md#pipeline-checks). Contributors should use their own fork pipelines. Maintainers should inspect pipeline changes before running code on isolated hosted runners.

Keep main protected. Release from a green main commit with a protected version tag. Verify the tag pipeline installs and removes all seven plugins from their individual Git paths. Update the pinned installation examples when preparing the next version. Review dependency and image digest changes in a separate merge request.
