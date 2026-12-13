# Office 3D for Paseo

Open Office and choose Full screen to see agents in a green and gold workspace. Use streamer mode for reduced display detail. Check the workspace and active agent before sending any instruction.

## Matchday

On your own host, open **Office cards → Matchday** or **Attention → Matchday** on a phone. The team sheet appears when a live office has agents at their desks. It closes if the host disconnects.

- **Squad** shows each agent once. Shirt numbers stay with agents until you close the sheet, even when the list changes order.
- **Action** puts requests first, oldest known wait first, followed by blocked tasks and duties, session errors and stalled claims.
- **In play** includes agents working, starting or waiting on sub-agents. A row marked **Supports #01** belongs to agent 01, even across workspaces.
- **Bench** shows idle agents without an alert.

Choose a row to open that agent’s session inside Office. Opening a row sends no instructions and grants no permissions. Streamer mode hides names, providers and workspace details on the team sheet. **Opening a session reveals the conversation.** The sheet uses existing Office events and keeps its numbers in memory only.

## Data and permissions

Office reads local agent and session activity and can interact with agents and files. SSH monitoring is disconnected. Streamer mode starts on. History Vault, undo, weather and automatic starts start off. Enabling the vault creates additional local conversation copies. Keep external branding, trackers, webhooks and Telegram unconfigured unless you intend to share data. Review [helper exclusions](docs/office.md) and [component provenance](vendor/SOURCES.md).

## Source and attribution

Otherhours maintains this independent adaptation of [allrested's paseo-office 0.8.0](https://github.com/allrested/paseo-office/tree/834e3de7363fdadb1ecfec9c938c3cdfb4533825). The original MIT license and bundled notices are retained. [UPSTREAM.json](UPSTREAM.json) records the exact base. The differences described above apply to this edition. Promotional images, standalone artwork and screenshots are excluded.

The [root license](LICENSE) identifies additional MIT and Apache 2.0 components. Keep the licenses and notices alongside the generated code.

## Install

Install just this plugin from the shared release on your Paseo daemon host.

~~~sh
paseo plugin install git:https://gitlab.com/otherhours/paseo-plugins.git:office --ref v2026.12.13
paseo plugin ls office
~~~

Check the [migration notes](../README.md#existing-installations) before changing the source of an installed plugin.

## Local development checkout

Use Paseo 0.20.3 or later with plugins enabled. Plugins run with host access. Review the source and the commit before trusting it. This build uses the ID `office`. Back up settings and remove a conflicting installation first. Use one source per ID.

~~~sh
git clone --branch v2026.12.13 --depth 1 https://gitlab.com/otherhours/paseo-plugins.git
cd paseo-plugins/office
git rev-parse HEAD
~~~

Review that revision, then register the checkout on the daemon host.

~~~sh
paseo plugin install "$PWD"
paseo plugin ls office
~~~

Keep the directory in place. For an update, review the diff, check out the reviewed commit and reload with `paseo plugin reload office`. To stop the plugin, run `paseo plugin disable office`. To unregister it, run `paseo plugin remove office`. Local plugin data may remain.

## Development

Use Node 22.18 or newer in the Node 22 line. Run the following commands from this directory. See the [shared CI configuration](../.gitlab-ci.yml) for platform prerequisites and any browser setup.

~~~sh
npm ci --ignore-scripts --no-fund
npm audit --audit-level=high
npm run check:world
npm run check:genui
npm run typecheck
npm test
npm run test:scripts
~~~

Read [contributing](../CONTRIBUTING.md), [security reporting](../SECURITY.md) and the [license](LICENSE). This project is maintained independently of Paseo.
