# Paseo plugins

Seven independent plugins for [Paseo](https://paseo.sh), maintained by Otherhours. Install just the ones you want. Each plugin directory contains a manifest, instructions and licensing details. The optional [branch review CLI](review/) and [Raycast commands](raycast/) run separately.

| Plugin | Choose it for | What to know |
| --- | --- | --- |
| [Dispatch](dispatch/) | Live agent queue, GitLab merge requests and failed CI jobs | GitLab checks are manual. The host chooses which projects are visible. |
| [Newton Heath](theme/) | Green and gold dark and light palettes | Client only. Select a palette in Appearance. |
| [Composer tools](tools/) | Drafts and editable handoffs captured at the next pause | Actions prepare editable drafts. You decide when to send them. |
| [Orchestrator](orchestrator/) | Team suggestions using tasks, profiles, budgets and past results | The lead controls worker launches. Start with a routing preview. |
| [Agent Usage](usage/) | Session totals, budgets and manual outcome tracking | Reads local agent logs. Remote collection requires SSH configuration. |
| [Bots](bots/) | Assistants, selective memory sharing and scheduled tasks | Automatic memory extraction starts off. Review the provider settings before enabling it. |
| [Chat Polish](polish/) | Chat layouts, typography and HTML tools | Optional browser and icon downloads. |

## Try the new workflow

The latest changes are in development. The `v2026.12.13` tag predates Dispatch, Form, outcome routing and Team drafts. It contains the retired Office plugin in place of Dispatch. Review the source and use the same full commit SHA for each plugin when testing these features on an isolated host.

For a single task, choose **Model for task** in a new Codex draft. For a failed pipeline, try this workflow. Each plugin also works on its own.

1. In [Dispatch](dispatch/), choose **Check GitLab → Investigate CI** on a failed merge request. Inspect the failed jobs. **Copy investigation** includes the observed commit and links to blocking jobs. Paste it into an unsent chat draft first so you keep the evidence when copying the plan.
2. In Command Center, open **Orchestrator · Plan a team → Describe task**. Paste the investigation and choose **Suggest**. Review the proposed task. Optionally enter the lowest remaining subscription percentage under **Add budget**. Select **Preview team** to check the roles, model choices and reasons.
3. Choose **Copy routing request** and paste it alongside the investigation in a [marked Orchestrator chat](orchestrator/#preview-in-a-chat). Review both before sending. The lead should ask before launching workers. Open **Dispatch** to follow the team and jump into a waiting session.
4. In an agent session, choose **Prepare handoff → Capture next pause**. Keep the panel open. Add what changed, files and test results, then review and copy the handoff. The panel never reads a transcript.
5. After committing a fix on a feature branch, use the [local review command](review/) to verify the checkout against the MR head. It prints a review request by default. **Copy Paseo Review** in [Raycast](raycast/) copies a request for a trusted local checkout. The optional Codex review runs only from the terminal after confirmation.
6. Record an outcome in **Agent Usage → Form**. To reuse one lesson, open a saved entry under **Bots → Memory** and choose **Copy to another bot**. Review the recipient and text. Each copy is independent and may become part of that bot's future prompts.

## Install a plugin

Use Paseo 0.20.3 or later with Git and plugins enabled on the daemon host. Bots and Chat Polish also need npm. Plugins run with host access. Read the plugin's data and permissions section and review the source before installing.

For example, install the Newton Heath palettes from the [tagged release](https://gitlab.com/otherhours/paseo-plugins/-/tree/v2026.12.13).

```sh
paseo plugin install git:https://gitlab.com/otherhours/paseo-plugins.git:theme --ref v2026.12.13
paseo plugin ls otherhours-theme
```

For another plugin, follow the command in its directory above. The part after `.git:` selects one folder. Each plugin has its own runtime ID and can be disabled independently.

### Preview an unreleased plugin

On a separate test daemon with plugins enabled, open the repository root at a reviewed commit. Use a clean checkout. Replace `dispatch` with any one of the folders above. Keep the checkout available for as long as the test daemon uses it.

~~~sh
git rev-parse HEAD
paseo plugin install "$PWD/dispatch"
paseo plugin ls otherhours-dispatch
~~~

The [Dispatch setup guide](dispatch/#add-gitlab-projects) covers project visibility. An empty configuration leaves GitLab off. To end the test run `paseo plugin remove otherhours-dispatch` on the same test host. Only one installation per plugin ID can be active.

## Existing installations

Plugin IDs are unchanged. Existing checkouts can keep running. The old standalone Git URLs are retired, so update their source before your next upgrade.

1. Run `paseo plugin ls` and note the plugin ID and current source. Back up settings and plugin data on the daemon host. Keep the old checkout until the switch is verified.
2. Finish active work and disable the existing plugin. Unregister it with `paseo plugin remove <id>` when ready to switch. Use only one source per ID.
3. Install the desired folder using its tagged command. Confirm the plugin is running and review settings, especially any integrations and memory preferences that carried over.

The [standalone archive](https://gitlab.com/otherhours/paseo-plugins-archive) retains earlier commits, discussions and tags. For work on this collection, use the [shared issue tracker](https://gitlab.com/otherhours/paseo-plugins/-/issues).

## Development and licensing

Clone the repository once and run the checks in the relevant plugin directory. Dependencies are locked separately so each folder works on its own. See [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md).

The collection is [MIT licensed](LICENSE). Each folder retains its license. The three adaptations record their source revisions in [Bots](bots/UPSTREAM.json), [Usage](usage/UPSTREAM.json) and [Chat Polish](polish/UPSTREAM.json). Third-party terms still apply. See the [UI component license](bots/client/rnr/LICENSE) and [icon license](polish/client/pierre-icons.LICENSE).

Otherhours maintains this collection independently of Paseo.
