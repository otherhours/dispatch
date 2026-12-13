# Security

Use a [confidential GitLab issue](https://gitlab.com/otherhours/paseo-plugins/-/issues/new) to report a suspected vulnerability. Select **Confidential** before submitting. If the option is missing, contact a maintainer privately. Keep sensitive details out of public issues, logs and merge requests.

Include the plugin folder, affected commit, Paseo version, platform, impact and a minimal reproduction using synthetic data. Redact credentials, local paths, account identifiers, transcripts and session logs. Maintainers review the current release and default branch.

Treat plugins as trusted programs. Inspect build steps, installed dependencies, data retention and outbound destinations before enabling them. The README in each plugin directory describes its access. Review changes to permissions and providers again before upgrading.
