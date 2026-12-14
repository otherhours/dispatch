# Dispatch

Open **Dispatch** in the sidebar or choose **Open Dispatch** in Command Center. The board follows the selected Paseo host. No GitLab account is required for the agent queue.

| View | What appears |
| --- | --- |
| Needs you | Permission requests, agent errors, unresolved reviews, failed checks and branch conflicts |
| In progress | Running sessions, background tasks on active sessions, drafts and queued pipelines |
| Review | Newly finished sessions, verified checks and requests that need a status check |

The sidebar number counts agents needing attention on this host. The board includes merge requests once checked. Changing the view filters both columns. Local numbers distinguish agents working on the same branch. They stay fixed until you close this board or change hosts. **Open agent** goes to the original conversation. Helpers marked as background, closed sessions and quiet idle agents stay off the board. Workspace change counts apply to the whole workspace.

## Install

Requires Paseo 0.20.3 or newer with plugins enabled. Dispatch is in development and is absent from the `v2026.12.13` release. From a reviewed checkout, run these commands in this directory on a test daemon host.

~~~sh
paseo plugin install "$PWD"
paseo plugin ls otherhours-dispatch
~~~

Keep the directory in place. After reviewing an update, run `paseo plugin reload otherhours-dispatch`. Use `paseo plugin disable otherhours-dispatch` to stop the plugin and `paseo plugin remove otherhours-dispatch` to unregister it. The host configuration file can remain after removal.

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
3. Choose **Copy investigation** to prepare a read-only draft for an agent. It includes the MR, observed SHA, pipeline and links to blocking jobs. If job details are unavailable, the draft asks the agent to check GitLab. Review the draft before sending it. If the MR, pipeline or allowed projects change during the check, refresh GitLab first.

## Data and permissions

Like other Paseo plugins, Dispatch runs with host access. The client renders host, workspace, branch, model and activity details. GitLab access is opt-in. On request, the server runs fixed GraphQL reads through the host's `glab` installation. Job checks select a failed pipeline from the last host snapshot. The host rechecks its project list before and after the read and builds the query from its own records. **Every client with access to this plugin on the daemon can request metadata from every configured project**, including private MR titles, branches, job names and stage names. Only enable projects suitable for that audience.

The plugin never requests MR descriptions, comments, job logs or diffs from GitLab. It stores no snapshots on disk and has no polling service. Opening an MR, pipeline or job uses the device's browser. Copied text excludes MR titles, branches, job names and stage names. Treat visible metadata and clipboard links as potentially sensitive. The plugin cannot approve, merge, run jobs or launch workers.

## Development

Use Node 22.18 or newer in the Node 22 line.

~~~sh
node --experimental-strip-types --test tests/*.test.mjs
~~~

The [mounted client tests](../.ci/dispatch.test.mjs) use the shared development packages. From the repository root after installing those packages with `npm ci --ignore-scripts` in `client-tests/`, run `node --test .ci/dispatch.test.mjs`. Dispatch itself has no install scripts or npm dependencies.

See [Contributing](../CONTRIBUTING.md), [Security](../SECURITY.md) and the [MIT license](LICENSE).
