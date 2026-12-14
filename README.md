# Paseo plugins

[Dispatch](dispatch/) brings the agent inbox, GitLab checks, team planning, composer tools, personal assistants and usage reports into **one Paseo installation**. Otherhours also maintains two optional appearance plugins.

| Plugin | Purpose | Starts active |
| --- | --- | --- |
| [Dispatch](dispatch/) | Coordinate work across sessions, providers and merge requests | Inbox, planner, composer tools and handoffs. GitLab needs an explicit project list. Assistants and Usage start off. |
| [Chat Polish](polish/) | Layout, typography and HTML tools | Separate installation with optional icon and browser downloads |
| [Newton Heath](theme/) | Green and gold palettes | Choose a palette in Appearance after installing |

The [review CLI](review/) and [Raycast commands](raycast/) are optional local tools. They require no additional plugin.

## Plugin releases

[GitLab releases](https://gitlab.com/otherhours/paseo-plugins/-/releases) use separate tags for Dispatch (`dispatch-vX.Y.Z`), Chat Polish (`polish-vX.Y.Z`) and Newton Heath (`theme-vX.Y.Z`). To pin a Git installation, use a published tag for that plugin as the `--ref` value. See [Plugin versions](CONTRIBUTING.md#plugin-versions) for the release workflow.

## Install Dispatch

This checkout contains the consolidated development version. The tag `v2026.12.13` predates Dispatch. Review the source before installing. Paseo plugins run with host access.

Use Paseo 0.20.3 or later, Git and npm on a daemon host with plugins enabled. From the root of a clean checkout at a reviewed commit, run the following on a test host.

~~~sh
git rev-parse HEAD
paseo plugin install "$PWD/dispatch"
paseo plugin ls otherhours-dispatch
~~~

Keep the directory available. For a Git installation, replace `FULL_COMMIT_SHA` with the reviewed revision.

~~~sh
paseo plugin install git:https://gitlab.com/otherhours/paseo-plugins.git:dispatch --ref FULL_COMMIT_SHA
~~~

## Existing installations

Already running any of the five previous plugins? Follow the [upgrade and rollback guide](dispatch/#upgrade-and-rollback) first. Dispatch keeps its ID. The other four standalone plugins can be disabled during migration and retained for rollback. Old release commands in the historical tags install the previous versions.

## Try one workflow

1. Open **Dispatch → Inbox**. [Configure GitLab](dispatch/#add-gitlab-projects) on the host and choose **Check GitLab**.
2. On a failed merge request, choose **Investigate CI → Plan investigation**. Review the commit-specific draft and suggested task in [Team planner](dispatch/docs/orchestrator.md). For a general review, choose **Plan review** instead.
3. Optionally add subscription budgets and choose **Load saved ratings** if Usage is enabled. Preview the team. When ready, choose **Copy task and routing request** and paste it into a [marked lead chat](dispatch/docs/orchestrator.md#preview-in-a-chat). Confirm the proposed workers before starting them.
4. In an active session, open **Prepare handoff** and [capture the next pause](dispatch/docs/tools.md#prepare-a-handoff). Add your decisions, files and checks before copying the result.
5. For repeat work, enable [Assistants](bots/) in Dispatch settings and create an assistant from a role template. Use [Ratings](usage/) to record observed results.

## Source and licensing

See [Contributing](CONTRIBUTING.md), [Security](SECURITY.md) and the [MIT license](LICENSE). Dispatch includes the original notices for [Bots](dispatch/notices/bots/LICENSE), [Usage](dispatch/notices/usage/LICENSE) and the [UI components](dispatch/client/bots/rnr/LICENSE). See the [Chat Polish icons](polish/client/pierre-icons.LICENSE) for separate terms.

The [Bots](bots/UPSTREAM.json), [Usage](usage/UPSTREAM.json) and [Chat Polish](polish/UPSTREAM.json) records track upstream revisions. The top-level Bots and Usage folders retain their guides and attribution. All five Dispatch modules ship under `dispatch/`. Otherhours maintains this collection independently of Paseo.
