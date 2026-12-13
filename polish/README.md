# Chat Polish for Paseo

Open the dashboard to preview chat layouts, typography and code styling. Select a built-in theme first. The dashboard updater is removed.

## Data and permissions

The HTML helper starts on demand for eligible agents and listens on loopback. It can process local images. Creating a new eligible agent may be necessary after restart. Optional icon sets are fetched from the npm registry when selected, with pinned hashes. Optional Chrome Headless Shell is fetched from Google storage with an integrity check. Keep the default icons if you do not want those downloads. Runtime dependencies install from npm. Third-party icon packs have their own terms and are excluded from this source distribution.

## Source and attribution

Otherhours maintains this independent adaptation of [lthieu96's paseo-chat-polish 0.21.0](https://github.com/lthieu96/paseo-chat-polish/tree/34dabcfe87f26f61cd221f1cf675a736d2717223). The original MIT license and bundled notices are retained. [UPSTREAM.json](UPSTREAM.json) records the exact base. The differences described above apply to this edition. Promotional images, standalone artwork and screenshots are excluded.

See the [Pierre icon license](client/pierre-icons.LICENSE). This release ships source. Review Sharp and libvips licenses before redistributing binaries.

## Install

Install just this plugin from the shared release on your Paseo daemon host.

~~~sh
paseo plugin install git:https://gitlab.com/otherhours/paseo-plugins.git:polish --ref v2026.12.13
paseo plugin ls paseo-chat-polish
~~~

Check the [migration notes](../README.md#existing-installations) before changing the source of an installed plugin.

## Local development checkout

Use Paseo 0.20.3 or later with plugins enabled. Plugins run with host access. Review the source and the commit before trusting it. This build uses the ID `paseo-chat-polish`. Back up settings and remove a conflicting installation first. Use one source per ID.

~~~sh
git clone --branch v2026.12.13 --depth 1 https://gitlab.com/otherhours/paseo-plugins.git
cd paseo-plugins/polish
git rev-parse HEAD
~~~

Review that revision, then install the locked runtime dependencies and register the checkout on the daemon host. Local directories require the npm step.

~~~sh
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
paseo plugin install "$PWD"
paseo plugin ls paseo-chat-polish
~~~

Keep the directory in place. For an update, review the diff, check out the reviewed commit, repeat the npm step above and reload with `paseo plugin reload paseo-chat-polish`. To stop the plugin, run `paseo plugin disable paseo-chat-polish`. To unregister it, run `paseo plugin remove paseo-chat-polish`. Local plugin data may remain.

## Development

Use Node 22.18 or newer in the Node 22 line. Run the following commands from this directory. See the [shared CI configuration](../.gitlab-ci.yml) for platform prerequisites and any browser setup.

~~~sh
npm ci --ignore-scripts --no-fund
npm audit --audit-level=high
npm run typecheck
npm test
~~~

Read [contributing](../CONTRIBUTING.md), [security reporting](../SECURITY.md) and the [license](LICENSE). This project is maintained independently of Paseo.
