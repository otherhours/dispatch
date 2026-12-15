# Dispatch

Open **Dispatch** in the sidebar or choose **Open Dispatch** in Command Center. With Team planner enabled, **Goals** opens first. Select a Git workspace on the current host, describe the outcome, and choose **Dispatch**. The default asks before edits. [Running goals](docs/goals.md) covers Bot assignments, approvals, schedules, isolation, retained data and recovery.

Select **Inbox** for the existing agent queue. The board follows the selected Paseo host. No GitLab account is required for goals or the agent queue.

| View | What appears |
| --- | --- |
| Needs you | Permission requests, agent errors, unresolved reviews, failed checks and branch conflicts |
| In progress | Running sessions, background tasks on active sessions, drafts and queued pipelines |
| Review | Newly finished sessions, verified checks and requests that need a status check |

The sidebar number counts agents needing attention on this host. The board includes merge requests once checked. Changing the view filters both columns. Local numbers distinguish agents working on the same branch. They stay fixed until you close this board or change hosts. **Open agent** goes to the original conversation. Helpers marked as background, closed sessions and quiet idle agents stay off the board. Workspace change counts apply to the whole workspace.

## Install

Requires Paseo 0.20.3 or newer with plugins enabled, Git and npm. The locked production dependencies install even when optional modules are off. Dispatch is in development and is absent from the `v2026.12.13` release. From a reviewed checkout, run these commands in this directory on a test daemon host.

~~~sh
paseo plugin install "$PWD"
paseo plugin ls otherhours-dispatch
~~~

Keep the directory in place. After reviewing an update, run `paseo plugin reload otherhours-dispatch`. Use `paseo plugin disable otherhours-dispatch` to stop the plugin and `paseo plugin remove otherhours-dispatch` to unregister it. The host configuration file can remain after removal.

## Version

**Dispatch → Settings → Modules** shows the version bundled with the client. See the [changelog](CHANGELOG.md) for changes by version. For a Git installation, use the revision in `paseo plugin ls otherhours-dispatch` to identify the exact commit.

## Modules

Open **Dispatch → Settings → Modules**, review the host-wide switches, select **Save modules**, then run `paseo plugin reload otherhours-dispatch` on that host. Restarting reloads the whole plugin. Finish active work first. The **Active** and **Off** labels describe the running version. Switches show what will be requested at the next startup.

| Module | Default | Scope |
| --- | --- | --- |
| Inbox | Always on | Live sessions on the selected host |
| GitLab | On, empty project list | Manual reads from approved projects |
| [Team planner](docs/orchestrator.md) | On | [Goals](docs/goals.md), task hints, model picker, previews and routing for marked sessions |
| [Composer and handoffs](docs/tools.md) | On | Editable drafts and local pause capture |
| [Assistants](../bots/) | Off | Bot profiles, per-bot memory, approvals, integrations, mail and scheduled tasks |
| [Usage and ratings](../usage/) | Off | Local log scanning, optional SSH collectors, costs and task outcomes |

When enabled, Assistants and Usage have their own tabs inside the same settings screen. Changing screens discards unsaved form edits. These switches control registration and service startup. All modules share one trusted plugin process. Only grant access to users who can use every enabled module on this host.

## Upgrade and rollback

1. Record your current installation sources and revisions. Back up the daemon configuration, plugin data and settings. Review integrations, paused tasks and any scheduled jobs before switching. Pause schedules separately if they must stay idle.
2. Finish active sessions. Disable the standalone IDs you have installed. Leave their data in place. Keep a copy of the old Dispatch revision if you are changing its source.

~~~sh
paseo plugin disable otherhours-router
paseo plugin disable otherhours-tools
paseo plugin disable personal-assistants
paseo plugin disable agent-usage-plugin
~~~

3. The previous Dispatch uses the same ID. If installed, disable it first. To change sources, unregister just that ID after backing it up. For a local checkout already pointing at this folder, update the checkout to the reviewed revision instead.
4. Optional offline step for Bots users. The new ID has its own approval settings. With both Bots and Dispatch disabled and the daemon stopped, run these commands from the repository root. The first previews the import. Use the second only after reviewing the old instructions. Set `PASEO_HOME` or pass `--home` with the absolute host home if needed.

~~~sh
node dispatch/scripts/import-preferences.mjs
node dispatch/scripts/import-preferences.mjs --apply
~~~

The helper copies known approval preferences and shared instructions once, leaves the old settings intact and refuses to overwrite Dispatch preferences. It turns automatic memory extraction off and limits future extraction to the chat provider by default. Without this step, Dispatch uses its own settings. Review them before chatting.

5. Start the host again. [Install Dispatch](../README.md#install-dispatch) or enable the updated local checkout. Configure the desired modules and reload. An enabled standalone ID blocks the corresponding module at Dispatch startup. Keep old plugins disabled while Dispatch owns their data. Update both ends of remote assistant connections to Dispatch.
6. Verify assistants, ratings, providers and approval choices. The assistant and usage modules reuse the existing `plugin-data/personal-assistants` and `plugin-data/agent-usage-plugin` directories. Enabling them can resume existing activity, including mail processing or configured remote collection. Private memory stays per bot. The optional copy action creates an independent entry.

To roll back, disable the bundle, restore the previous source and settings from your backup, then re-enable the standalone installations. Reconcile newer data before restoring old files. Never run two owners of the same data directory.

## Add GitLab projects

1. On the daemon host, make the GitLab CLI (`glab`) available on the daemon's PATH. Check its sign-in for gitlab.com. Use an account with read access only to the projects you want visible.
2. Create `plugin-data/otherhours-dispatch/projects.json` inside the daemon's Paseo home (`$PASEO_HOME` or `~/.paseo`). Use a regular UTF-8 file with a JSON array of up to six project paths, at most 4 KiB. The plugin never needs your token in this file.
3. Choose **Check GitLab**. Use **Refresh GitLab** to re-read the configuration and check again. A missing file or an empty array leaves the integration off.

~~~json
["group/project", "group/subgroup/second-project"]
~~~

The daemon environment variable `PASEO_DISPATCH_PROJECTS` takes precedence over the file. It accepts comma-separated paths. Setting it to an empty value disables GitLab checks. Self-managed GitLab and arbitrary hosts are unsupported.

Each check reads up to 12 recently updated open merge requests per project. Partial lists and unavailable projects are marked. The board shows the time of the last check. A passing status requires GitLab to report a mergeable request and a successful pipeline for its current head SHA. Older pipelines, merged-result SHAs and unavailable pipeline data may require a manual check. Branch matches within the returned requests suggest possible stack order. Check the actual dependencies and approvals in GitLab before merging.

**Copy handoff** prepares a read-only review request with a canonical link, an observed head SHA when available, fixed instructions and any related MR numbers. **Copy briefing** summarizes the entire board and includes project links and statuses. Both use the system clipboard. Review the text before sharing it with an agent or another provider. No message is sent automatically.

## Investigate a failed pipeline

1. Choose **Check GitLab** and open **Needs you**. **Investigate CI** appears for a failed pipeline when the MR head SHA and pipeline owner match the project being checked. For a fork pipeline or unverified head, inspect the MR directly in GitLab.
2. Choose **Investigate CI** to recheck the open MR and read up to five failed jobs, excluding retried attempts. The card shows the job name, stage, exit code when available, and whether the failure was allowed. A job number opens GitLab. Use **Pipeline** for the complete list.
3. Choose **Plan investigation** to open the reviewed task in Team planner, or **Copy investigation** to prepare a read-only draft for an agent. It includes the MR, observed SHA, pipeline and links to blocking jobs. If job details are unavailable, the draft asks the agent to check GitLab. Review the draft before sending it. If the MR, pipeline or allowed projects change during the check, refresh GitLab first.

## Data and permissions

Like other Paseo plugins, Dispatch runs with host access. The client renders host, workspace, branch, model and activity details. GitLab access is opt-in. On request, the server runs fixed GraphQL reads through the host's `glab` installation. Job checks select a failed pipeline from the last host snapshot. The host rechecks its project list before and after the read and builds the query from its own records. **Every client with access to this plugin on the daemon can request metadata from every configured project**, including private MR titles, branches, job names and stage names. Only enable projects suitable for that audience.

The GitLab module never requests MR descriptions, comments, job logs or diffs from GitLab. It stores no snapshots on disk and has no polling service. Opening an MR, pipeline or job uses the device's browser. Copied text excludes MR titles, branches, job names and stage names. Treat visible metadata and clipboard links as potentially sensitive. GitLab actions cannot approve, merge, run jobs or launch workers. Assistants can start tasks and use configured services when enabled.

For details on log retention, remote access and private data, read the [Usage guide](../usage/) and [Assistants guide](../bots/). The planner can load recent aggregate ratings on request. It never needs the underlying task history or transcripts.

## Development

Use Node 22.18 or later in the Node 22 line. See [Contributing](../CONTRIBUTING.md), [Security](../SECURITY.md) and the [MIT license](LICENSE). The module notices are in [notices](notices/).
