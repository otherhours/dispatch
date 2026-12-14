# Bots for Paseo

Create a personal assistant in the sidebar. Configure its role and review permissions before enabling tools, scheduled tasks or integrations. The Apple Apps bridge is excluded from this edition.

## Data and permissions

**Automatic memory extraction starts off on a fresh installation.** Enabling it can send up to 2,000 characters each from a user message and reply, plus up to five memory summaries, to a background agent. The chat provider is required by default. Disabling that restriction permits another configured provider to receive this material. Existing explicit preferences can carry over. Check both switches before sending a message. Manual memory, chat, mail, configured services and scheduled tasks operate separately. Runtime dependencies install from npm.

## Copy one memory to another bot

Open a saved entry in **Memory**, choose **Copy to another bot**, select a bot on the same host, and review the details before pressing **Copy memory**. Both bots must have memory enabled. The optional project tag helps with search. The recipient can use this memory across all its projects, including in scheduled tasks and prompts sent to its AI provider. Check the text and tag for secrets yourself. The copy action blocks some common credential formats and makes no AI request.

The recipient gets an independent, unpinned entry with the reviewed text, category, expiry and any new project tag. Its summaries are regenerated locally. The source bot’s name appears in settings. Old tags, custom summaries, entities, access records and history stay with the original. Matching text, including archived or expired entries, prevents a duplicate. To undo, archive the copy in the recipient’s **Memory** tab and delete it from the archive if needed. Changes and deletions never sync between bots.

## Source and attribution

Otherhours maintains this independent adaptation of [zwmmm's paseo-bots-plugin 0.5.0](https://github.com/zwmmm/paseo-bots-plugin/tree/8c272ae07ba2d1fd5ae40334363116d6cbb8055c). The original MIT license and bundled notices are retained. [UPSTREAM.json](UPSTREAM.json) records the exact base. The differences described above apply to this edition. Promotional images, standalone artwork and screenshots are excluded.

The React Native components retain their [separate license](client/rnr/LICENSE).

## Install

Install just this plugin from the shared release on your Paseo daemon host.

~~~sh
paseo plugin install git:https://gitlab.com/otherhours/paseo-plugins.git:bots --ref v2026.12.13
paseo plugin ls personal-assistants
~~~

Check the [migration notes](../README.md#existing-installations) before changing the source of an installed plugin.

## Local development checkout

Use Paseo 0.20.3 or later with plugins enabled. Plugins run with host access. Review the source and the commit before trusting it. This build uses the ID `personal-assistants`. Back up settings and remove a conflicting installation first. Use one source per ID.

~~~sh
git clone --branch v2026.12.13 --depth 1 https://gitlab.com/otherhours/paseo-plugins.git
cd paseo-plugins/bots
git rev-parse HEAD
~~~

Review that revision, then install the locked runtime dependencies and register the checkout on the daemon host. Local directories require the npm step.

~~~sh
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
paseo plugin install "$PWD"
paseo plugin ls personal-assistants
~~~

Keep the directory in place. For an update, review the diff, check out the reviewed commit, repeat the npm step above and reload with `paseo plugin reload personal-assistants`. To stop the plugin, run `paseo plugin disable personal-assistants`. To unregister it, run `paseo plugin remove personal-assistants`. Local plugin data may remain.

## Development

Use Node 22.18 or newer in the Node 22 line. Run the following commands from this directory. See the [shared CI configuration](../.gitlab-ci.yml) for platform prerequisites and any browser setup.

~~~sh
npm ci --ignore-scripts --no-fund
npm audit --audit-level=high
npm run typecheck
npm test
~~~

Read [contributing](../CONTRIBUTING.md), [security reporting](../SECURITY.md) and the [license](LICENSE). This project is maintained independently of Paseo.
