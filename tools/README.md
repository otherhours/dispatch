# Composer tools for Paseo

Choose an action in the composer. Each one preserves your existing text and adds an editable draft. Select the same action twice to keep a single copy at the end.

| Action | Draft |
| --- | --- |
| Second review | Ask a Reviewer to inspect a change, or review in the same conversation. |
| Watch MR | Ask the agent to follow checks and comments on a GitLab merge request. |
| Check UI | Check a local preview on desktop and mobile. |
| Handoff brief | Summarize decisions, changes and outstanding work. |

## Prepare a handoff

Open the source conversation and choose **Prepare handoff** in Command Center. This local panel works even if the model has stopped responding. The original **Handoff brief** composer action is still available when you want the current agent to write a summary.

1. Check the live status, model, branch, background jobs and workspace line counts when available. Counts cover the whole workspace, including edits from other sessions.
2. While a turn runs, choose **Capture next pause** and keep the panel open. A stop, error or request for input freezes the first observed snapshot. Choose **Use live status** to follow the agent again. Capture never stops a turn or grants permission.
3. Enter an objective or choose **Use session title** to import a short title. Titles can contain private prompt text. Review the result and add decisions, file names, checks, risks and the next step. Paseo’s session summary supplies no file list or test results. Missing checks remain unverified. The suggested next step follows the session state until you replace it.
4. Review the exact preview. **Copy handoff** writes it to your device clipboard. Paste it in a new conversation and check the destination workspace, provider and permissions before sending.

Only the open panel keeps notes and a captured snapshot. Closing it or losing the source session can discard both. The panel never fetches chat history, opens files or runs a model. Copying is always manual. This feature requires a checkout containing the panel and a client that supports agent panels.

## Team drafts

Open **Team drafts** in the composer or its overflow menu. Search for a name or keyword such as `quota`, `pipeline` or `rating`. The menu and MR link recognition are part of this checkout. The older `v2026.12.13` release below includes the four original actions.

| Action | When to use it |
| --- | --- |
| Route task | Start with your task or fill the selected placeholder. Preview a plan with roles, model choices and blockers. If Orchestrator is unavailable, the draft asks for a plan in the current chat. |
| Triage CI | Paste a link from Dispatch or GitLab. Request a one-time check of the latest commit and a repair handoff. |
| Rate result | Ask for the actual model, role, corrections and checks. Choose the outcome yourself in **Agent Usage → Form → Record result**. |

**Watch MR** and **Triage CI** look for one distinct HTTPS merge request link on `gitlab.com`. They select the link in the added text so you can confirm it. They omit tab suffixes, queries and fragments from the generated link. If the target is ambiguous or missing, replace the selected `<GitLab MR URL>` placeholder. Your original text stays intact, so remove sensitive links or parameters before sending.

For optional routing evidence, choose **Agent Usage → Form → Export → Copy for Orchestrator**. Review the aggregate JSON, then paste it next to your task in a [configured Orchestrator chat](../orchestrator/README.md) before choosing **Route task**. The plugin never reads ratings or the clipboard on its own.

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
