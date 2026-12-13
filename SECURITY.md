# Security

Use a [confidential GitLab issue](https://gitlab.com/otherhours/paseo-plugins/-/issues/new) to report a suspected vulnerability. Select **Confidential** before submitting. If the option is missing, contact a maintainer privately. Keep sensitive details out of public issues, logs and merge requests.

Include the plugin folder, affected commit, Paseo version, platform, impact and a minimal reproduction using synthetic data. Redact credentials, local paths, account identifiers, transcripts and session logs. Maintainers review the current release and default branch.

Treat plugins as trusted programs. Inspect build steps, installed dependencies, data retention and outbound destinations before enabling them. The README in each plugin directory describes its access. Review changes to permissions and providers again before upgrading.

## Pipeline checks

Merge requests in this project, default branch pipelines and release tags scan the whole repository, even when only one plugin changed. Scheduled default branch pipelines and tags also scan the Git history for secrets.

- GitLab Advanced SAST checks source code. Forks without Advanced SAST use GitLab's Semgrep analyzer.
- GitLab dependency scanning checks all six npm lockfiles, including development dependencies. Each package must produce a CycloneDX inventory. Orchestrator has no npm dependencies. Forks without GitLab dependency scanning still run the npm checks.
- The pipeline blocks failed or incomplete scans, every secret detection finding and High, Critical or Unknown severity code and dependency findings. Inspect the restricted reports in the scanner jobs. Artifacts are limited to maintainers with a seven-day expiration.
- Before plugin tests, the policy checks published manifests, npm configuration, registry URLs and SHA-512 integrity fields. Only Bots and Chat Polish have approved install commands. Both disable lifecycle scripts.
- Each npm test job verifies package signatures and available provenance attestations. The npm audits block runtime advisories at Low and above and development advisories at High and above.

Run `node --test .ci/security.test.mjs` and `node .ci/security.mjs plugins` from the repository root to check the policy locally. Review changes to install commands, package inventory and pinned analyzer images alongside the policy. Use the confidential reporting process above for sensitive results.
