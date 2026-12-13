# Composer tools for Paseo

Choose an action in the composer. Each one preserves your existing text and adds an editable draft. Select the same action twice to keep a single copy at the end.

| Action | Draft |
| --- | --- |
| Second review | Ask a Reviewer to inspect a change, or review in the same conversation. |
| Watch MR | Fill in the selected GitLab merge request URL to follow checks and comments. |
| Check UI | Check a local preview on desktop and mobile. |
| Handoff brief | Summarize decisions, changes and outstanding work. |

## Data and permissions

This is a client-only plugin. Nothing is submitted automatically. When you send a draft, the selected agent may use its configured tools, accounts and provider. Review the text and access first.

## Install

Install just this plugin from the shared release on your Paseo daemon host.

~~~sh
paseo plugin install git:https://gitlab.com/otherhours/paseo-plugins.git:tools --ref v2026.12.13
paseo plugin ls otherhours-tools
~~~

Check the [migration notes](../README.md#existing-installations) before changing the source of an installed plugin.

## Local development checkout

Use Paseo 0.20.3 or later with plugins enabled. Plugins run with host access. Review the source and the commit before trusting it. This build uses the ID `otherhours-tools`. Back up settings and remove a conflicting installation first. Use one source per ID.

~~~sh
git clone --branch v2026.12.13 --depth 1 https://gitlab.com/otherhours/paseo-plugins.git
cd paseo-plugins/tools
git rev-parse HEAD
~~~

Review that revision, then register the checkout on the daemon host.

~~~sh
paseo plugin install "$PWD"
paseo plugin ls otherhours-tools
~~~

Keep the directory in place. For an update, review the diff, check out the reviewed commit and reload with `paseo plugin reload otherhours-tools`. To stop the plugin, run `paseo plugin disable otherhours-tools`. To unregister it, run `paseo plugin remove otherhours-tools`. Local plugin data may remain.

## Development

Use Node 22.18 or newer in the Node 22 line. Run the following commands from this directory. See the [shared CI configuration](../.gitlab-ci.yml) for platform prerequisites and any browser setup.

~~~sh
npm ci --ignore-scripts --no-fund
npm audit --audit-level=high
npm test
~~~

Read [contributing](../CONTRIBUTING.md), [security reporting](../SECURITY.md) and the [license](LICENSE). This project is maintained independently of Paseo.
