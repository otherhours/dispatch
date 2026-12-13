# Orchestrator for Paseo

Plan a coding task with the models and worker profiles available in Paseo. A change can include planning, design, one implementation stage and independent review. A simple answer stays with the lead.

## Try a routing preview

Create a Codex profile with a system prompt starting with the exact marker on the first line. Open a new interactive session with it.

~~~text
[otherhours-orchestrator]
Use list_profiles and otherhours_route to propose stages. Show roles, model choices and blockers. Ask before starting any workers or sharing work with another provider.
~~~

Ask for a preview of a standard UI change with codexOnly set to true. The tool returns a plan. The lead decides whether to launch workers with its own Paseo tools.

Optional profiles named Architect, Builder, Reviewer and Designer influence routing. Eligible pinned models take priority. Otherwise the router ranks available models by task, model family, fresh quota and provider defaults. Missing quota stays unknown. Blocked stages require review. Reviewer and Designer profiles can select Antigravity for review, design or verification. Codex is the fallback.

## Data and permissions

The server attaches the planner only to marked interactive Codex sessions. It reads profile configuration and provider capabilities through Paseo. Provider discovery may contact services through the host. The planner does not launch agents or send task text. Only pass availability and quota metadata to the tool. The lead controls any subsequent delegation.

## Install

Install just this plugin from the shared release on your Paseo daemon host.

~~~sh
paseo plugin install git:https://gitlab.com/otherhours/paseo-plugins.git:orchestrator --ref v2026.12.13
paseo plugin ls otherhours-router
~~~

Check the [migration notes](../README.md#existing-installations) before changing the source of an installed plugin.

## Local development checkout

Use Paseo 0.20.3 or later with plugins enabled. Plugins run with host access. Review the source and the commit before trusting it. This build uses the ID `otherhours-router`. Back up settings and remove a conflicting installation first. Use one source per ID.

~~~sh
git clone --branch v2026.12.13 --depth 1 https://gitlab.com/otherhours/paseo-plugins.git
cd paseo-plugins/orchestrator
git rev-parse HEAD
~~~

Review that revision, then register the checkout on the daemon host.

~~~sh
paseo plugin install "$PWD"
paseo plugin ls otherhours-router
~~~

Keep the directory in place. For an update, review the diff, check out the reviewed commit and reload with `paseo plugin reload otherhours-router`. To stop the plugin, run `paseo plugin disable otherhours-router`. To unregister it, run `paseo plugin remove otherhours-router`. Local plugin data may remain.

## Development

Use Node 22.18 or newer in the Node 22 line. Run the following commands from this directory. See the [shared CI configuration](../.gitlab-ci.yml) for platform prerequisites and any browser setup.

~~~sh
node --experimental-strip-types --test router.test.mjs
~~~

Read [contributing](../CONTRIBUTING.md), [security reporting](../SECURITY.md) and the [license](LICENSE). This project is maintained independently of Paseo.
