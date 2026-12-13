# Newton Heath for Paseo

Choose **Newton Heath Dark** or **Newton Heath Light** in Appearance for a green and gold workspace. Select another palette to switch back.

## Data and permissions

The client registers two palettes. There is no server component, storage, agent interaction or network request.

## Install

Install just this plugin from the shared release on your Paseo daemon host.

~~~sh
paseo plugin install git:https://gitlab.com/otherhours/paseo-plugins.git:theme --ref v2026.12.13
paseo plugin ls otherhours-theme
~~~

Check the [migration notes](../README.md#existing-installations) before changing the source of an installed plugin.

## Local development checkout

Use Paseo 0.20.3 or later with plugins enabled. Plugins run with host access. Review the source and the commit before trusting it. This build uses the ID `otherhours-theme`. Back up settings and remove a conflicting installation first. Use one source per ID.

~~~sh
git clone --branch v2026.12.13 --depth 1 https://gitlab.com/otherhours/paseo-plugins.git
cd paseo-plugins/theme
git rev-parse HEAD
~~~

Review that revision, then register the checkout on the daemon host.

~~~sh
paseo plugin install "$PWD"
paseo plugin ls otherhours-theme
~~~

Keep the directory in place. For an update, review the diff, check out the reviewed commit and reload with `paseo plugin reload otherhours-theme`. To stop the plugin, run `paseo plugin disable otherhours-theme`. To unregister it, run `paseo plugin remove otherhours-theme`. Local plugin data may remain.

## Development

Use Node 22.18 or newer in the Node 22 line. Run the following commands from this directory. See the [shared CI configuration](../.gitlab-ci.yml) for platform prerequisites and any browser setup.

~~~sh
npm ci --ignore-scripts --no-fund
npm audit --audit-level=high
npm test
~~~

Read [contributing](../CONTRIBUTING.md), [security reporting](../SECURITY.md) and the [license](LICENSE). This project is maintained independently of Paseo.
