# Agent Usage for Paseo

Open Agent Usage to compare token totals, estimates and budgets across local sessions. Start with local data. Add an SSH host only if you want remote collection.

## Data and permissions

The daemon reads supported local agent logs and databases. The scanner omits prompt-derived titles. Project names, session identifiers and usage totals remain. Archived totals for deleted logs expire after 90 days by default. An explicit zero means unlimited retention. Registry polling is disabled. Remote collection runs a collector over SSH and can save an incremental cache on the remote host. Prefer keys. Password configuration can persist credentials in hosts.json on the daemon host. Keep it private.

## Source and attribution

Otherhours maintains this independent adaptation of [CasonMo's paseo-agent-usage 0.9.1](https://github.com/CasonMo/paseo-agent-usage/tree/609903de7466d7d68c5f97a9e60d4a51769f5a25). The original MIT license and bundled notices are retained. [UPSTREAM.json](UPSTREAM.json) records the exact base. The differences described above apply to this edition. Promotional images, standalone artwork and screenshots are excluded.

## Install

Install just this plugin from the shared release on your Paseo daemon host.

~~~sh
paseo plugin install git:https://gitlab.com/otherhours/paseo-plugins.git:usage --ref v2026.12.13
paseo plugin ls agent-usage-plugin
~~~

Check the [migration notes](../README.md#existing-installations) before changing the source of an installed plugin.

## Local development checkout

Use Paseo 0.20.3 or later with plugins enabled. Plugins run with host access. Review the source and the commit before trusting it. This build uses the ID `agent-usage-plugin`. Back up settings and remove a conflicting installation first. Use one source per ID.

~~~sh
git clone --branch v2026.12.13 --depth 1 https://gitlab.com/otherhours/paseo-plugins.git
cd paseo-plugins/usage
git rev-parse HEAD
~~~

Review that revision, then register the checkout on the daemon host.

~~~sh
paseo plugin install "$PWD"
paseo plugin ls agent-usage-plugin
~~~

Keep the directory in place. For an update, review the diff, check out the reviewed commit and reload with `paseo plugin reload agent-usage-plugin`. To stop the plugin, run `paseo plugin disable agent-usage-plugin`. To unregister it, run `paseo plugin remove agent-usage-plugin`. Local plugin data may remain.

## Development

Use Node 22.18 or newer in the Node 22 line. Run the following commands from this directory. See the [shared CI configuration](../.gitlab-ci.yml) for platform prerequisites and any browser setup.

~~~sh
npm ci --ignore-scripts --no-fund
npm audit --audit-level=high
npm run build:collector
npm run check
node --import tsx scripts/otherhours.test.ts
~~~

Read [contributing](../CONTRIBUTING.md), [security reporting](../SECURITY.md) and the [license](LICENSE). This project is maintained independently of Paseo.
