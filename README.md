# Paseo plugins

Eight independent plugins for [Paseo](https://paseo.sh), maintained by Otherhours. Install just the ones you want. Each directory contains a plugin manifest, instructions and licensing details.

| Plugin | Choose it for | What to know |
| --- | --- | --- |
| [Dispatch](dispatch/) | Live agent attention queue and GitLab merge requests | GitLab checks are manual. The host chooses which projects are visible. |
| [Newton Heath](theme/) | Green and gold dark and light palettes | Client only. Select a palette in Appearance. |
| [Composer tools](tools/) | Review, triage, routing and handoff drafts | Actions prepare editable drafts. You decide when to send them. |
| [Orchestrator](orchestrator/) | Planning multi-agent work with profiles, models and optional past results | The lead controls worker launches. Start with a routing preview. |
| [Agent Usage](usage/) | Session totals, budgets and manual outcome tracking | Reads local agent logs. Remote collection requires SSH configuration. |
| [Bots](bots/) | Personal assistants, memory and scheduled tasks | Automatic memory extraction starts off. Review the provider settings before enabling it. |
| [Chat Polish](polish/) | Chat layouts, typography and HTML tools | Optional browser and icon downloads. |
| [Office 3D](office/) | Following agents on the Matchday team sheet and in a shared 3D workspace | Reads session activity. Streamer mode starts on. |

## Try the new workflow

The latest changes are in development. The seven plugins at `v2026.12.13` predate Dispatch, Matchday, Form, outcome routing and Team drafts. Review the source and use the same full commit SHA for each plugin when testing these features on an isolated host.

For a single task, select **Model for task** in a new Codex draft. Choose the task and model you want. Your prompt stays in the composer. For a larger change, try this workflow.

1. In **Dispatch**, choose **Copy handoff** for one merge request. Paste it into the composer. For a CI failure you can add **Team drafts → Triage CI**. Review the text before sending.
2. To plan a follow-up change, choose **Orchestrator · Plan a team** in Command Center. Copy the routing request and paste it next to your task in a [marked Orchestrator chat](orchestrator/#preview-in-a-chat). You can also start in the composer with **Team drafts → Route task**.
3. Review the proposed stage and approve the workers you want the lead to start. Open **Matchday** in Office to follow the team or jump into a waiting session.
4. Choose **Rate this agent** in Command Center or record a result in **Agent Usage → Form**. You can copy the recent totals into a future routing preview. Each transfer is explicit.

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

The collection is [MIT licensed](LICENSE). Each folder retains its license. The four adaptations record their source revisions in [Bots](bots/UPSTREAM.json), [Usage](usage/UPSTREAM.json), [Chat Polish](polish/UPSTREAM.json) and [Office](office/UPSTREAM.json). Third-party terms still apply. See the [UI component license](bots/client/rnr/LICENSE), [icon license](polish/client/pierre-icons.LICENSE), [Office notices](office/LICENSE), [Office provenance](office/vendor/SOURCES.md) and [Paseo SSH notice](office/server/ssh/LICENSE.paseo).

Otherhours maintains this collection independently of Paseo.
