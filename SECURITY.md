# Security

Use a [confidential GitLab issue](https://gitlab.com/otherhours/paseo-plugins/-/issues/new) to report a suspected vulnerability. Select **Confidential** before submitting. If the option is missing, contact a maintainer privately. Keep sensitive details out of public issues, logs and merge requests.

Include the plugin folder, affected commit, Paseo version, platform, impact and a minimal reproduction using synthetic data. Redact credentials, local paths, account identifiers, transcripts and session logs. Maintainers review the current release and default branch.

Treat plugins as trusted programs. Inspect build steps, installed dependencies, data retention and outbound destinations before enabling them. The README in each plugin directory describes its access. Review changes to permissions and providers again before upgrading.

## Dispatch

Each enabled module shares the daemon plugin process and its host access. Module switches control startup, with no separate sandbox per module. Treat all connected clients as trusted. Settings apply on reload. Assistants and Usage start disabled. Read the [migration guide](dispatch/#upgrade-and-rollback) before enabling them on an existing installation. Their data directories are reused. Old and new installations must never write to the same data concurrently.

## Optional local commands

Run the [branch review](review/) and [Raycast](raycast/) commands from a trusted checkout with trusted Git configuration and CLI tools. Only configure worktrees you control. Raycast can display session counts and copy a review draft to the macOS clipboard. Clipboard history or sync can retain the draft. Keep project aliases and private paths out of the repository.

The review command has a local preflight. Its optional `--codex` mode requires a full HEAD, a clean checkout and confirmation. It uses a read-only shell sandbox. A configured provider may receive code and local context, and integrations may have separate access. Check those settings before confirming. No review command posts to GitLab.

## Pipeline checks

Merge requests in this project, default branch pipelines and release tags check every plugin manifest and lockfile, even when only one plugin changed. Scheduled default branch pipelines, release pipelines and tags also scan the Git history for secrets.

- GitLab Advanced SAST checks changed code and its dependents in merge requests and performs a full scan on the default branch and release tags. Forks without Advanced SAST use GitLab's Semgrep analyzer.
- GitLab dependency scanning checks all five npm lockfiles, including the shared `client-tests/` development dependencies and `release/` tooling. Each package must produce a CycloneDX inventory. The five integrated modules share the Dispatch dependency tree. Forks without GitLab dependency scanning still run the npm checks.
- The pipeline blocks failed or incomplete scans, every secret finding, new High findings and all Critical or Unknown findings. Tags and protected default branch release pipelines block **all** High findings, including existing ones. Maintainers can inspect the restricted reports in the scanner jobs. Artifacts have a seven-day expiration.
- Before plugin tests, the policy checks published manifests, npm configuration, registry URLs and SHA-512 integrity fields. Only Dispatch and Chat Polish have approved install commands. Both disable lifecycle scripts.
- Each npm test job verifies package signatures and available provenance attestations. The npm audits block runtime advisories at Low and above and development advisories at High and above.

### Check a fix before merging

To check a fix against the whole project before merging, include `[full-sast]` in the title of the latest commit on the source branch. Repeat the marker on subsequent commits that need a full scan.

### Existing findings

[The baseline](.ci/security-baseline.json) records fingerprints of existing High findings from the first scan of the published plugin trees. It contains no raw reports. GitLab still reports these findings. Each fingerprint includes the scanner finding ID, severity, file and location or package version. Fixes must remove the corresponding fingerprints in the same merge request. The gate lists stale fingerprints to remove. Do not regenerate the baseline to pass a failing pipeline.

Run `node --test .ci/security.test.mjs` and `node .ci/security.mjs plugins` from the repository root to check the policy locally. Review changes to install commands, package inventory and pinned analyzer images alongside the policy. Use the confidential reporting process above for sensitive results.
