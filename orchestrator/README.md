# Orchestrator for Paseo

Preview a team for a coding task in Command Center or an interactive Codex session. The lead gets a model, settings, a handoff and a fallback for each eligible role. Questions stay with the lead. The plugin never starts a worker.

The Team planner, outcome ratings, checkpoints and fallbacks below are in the development checkout. The installation example uses the older `v2026.12.13` release. To try the new features, review and install a checkout that contains them.

## Pick a model for one draft

In a new Codex draft, open **Model for task** in the composer or overflow menu. Search for Build, Complex build, Investigate, Plan, Review, Design or Verify. Each option shows the model you would apply and its reason. Choose a row to apply **only the model**. You can change it again with Paseo's regular picker.

The menu uses one read of the host's configured profiles and provider catalog. It does not read your prompt, send your search text, change providers, adjust permissions, send a message or edit an existing session. Search is local. Suggestions expire after 30 seconds. If you change hosts or the draft's current model, reopen the picker. A provider can still reject a model that's unavailable in the actual workspace.

Set the optional **Builder** profile's model to pin eligible build suggestions, or leave it unset to let task complexity influence the choice. The menu never writes a default to a profile. It uses the host's catalog without quota or rating input. For a full lineup with ratings, use the Team planner.

## Try the Team planner

1. Open **Orchestrator · Plan a team** from Paseo's Command Center. This works before you open a chat.
2. Choose **Describe task**, paste a short instruction such as “Investigate the failed pipeline for this change” and select **Suggest**. Local English keyword rules suggest an editable task, complexity and UI setting. If the request is unclear, choose the settings yourself. You can also skip the text field entirely.
3. Keep **Codex only** selected for a single provider. Optionally set a minimum context window or choose **Add ratings** to paste an aggregate Form export.
4. To account for subscriptions, select **Add budget**. Enter the lowest remaining percentage across applicable windows, from 0 to 100. Leave unknown providers blank. Zero blocks even a pinned model. Readings expire after 15 minutes. Clear them sooner if accounts or limits change.
5. Choose **Preview team**. Check the roles, handoffs, model reasons, backups and any blocks. Editing the inputs clears the old lineup. No workers start.
6. Choose **Copy routing request** or **Copy request with ratings**. Paste it alongside your actual task in a marked chat. Review the included ratings and budget readings before sending them to a provider.

The description stays in the client. The preview sends structured options, any aggregate ratings and any manual percentages with their entry times to the selected host. The screen uses that host's default catalog. It has no workspace directory or automatic quota feed. The chat tool can recheck the actual workspace and consider fresh quota information. See the [server interface](server/README.md).

## Preview in a chat

Create a Codex profile with this exact marker on the first line of its system prompt. Open a new interactive session with it.

~~~text
[otherhours-orchestrator]
Use list_profiles and otherhours_route to propose stages. Show roles, model choices, handoffs and blockers. Ask before starting any workers or sharing work with another provider. Wait for every handoff in a stage before advancing.
~~~

Ask the lead to preview a complex UI change using Codex only. [Composer Tools](../tools/) can prepare an editable **Route task** draft. The planner takes routing fields alone, so the lead keeps the task description out of its tool input.

~~~json
{
  "intent": "change",
  "complexity": "complex",
  "ui": true,
  "codexOnly": true
}
~~~

For a task with eligible models, the preview proposes three stages.

| Stage | Workers | What the lead checks |
| --- | --- | --- |
| 1 | Architect and Designer in parallel | Confirm scope, files, interaction states and acceptance checks. |
| 2 | Builder alone | Inspect the diff and results of the agreed checks. |
| 3 | Reviewer and Verifier in parallel | Compare independent findings against the acceptance checks. |

Use `next.action` to decide what to do. On `confirm`, obtain approval before starting that stage through the lead's Paseo tools. `crossProvider` flags a pending Antigravity assignment. On `resolve`, pause the entire stage and review its blockers. On `finish`, summarize the outcomes. On `stop`, return unresolved work to the user.

Once the lead has checked every handoff in a stage, preview the same task again with `completedStages` incremented. The tool omits the old assignments. If a worker fails, stop it first, add its `provider/model` to `unavailable`, then preview again. A fallback is a suggestion only. Never run overlapping writers.

For changes needing repairs, reset `completedStages` to zero and set `repairRound` to 1, then 2 if needed. Each repair starts with Builder alone and requires a separate review. Round 3 stops. Start a new plan at zero if the task changes. These counters come from the lead. The planner has no persistent state and cannot verify approvals or completion.

## How model selection works

- Add optional Paseo profiles named Architect, Builder, Designer and Reviewer. Explorer uses Architect's settings and Verifier uses Designer's. Choose a model in a profile to pin it, or leave it unset for task-based selection.
- The router checks provider readiness, selectable models, supervised modes, exclusions, `minContextTokens` and quota. Unknown context fails a requested minimum. Eligible pins take priority. A depleted model cannot be pinned past a zero balance.
- Designer and Reviewer profiles configured for Antigravity enable it for design, verification and review. Codex is the fallback. Use `codexOnly` to exclude Antigravity from assignments.
- Supply optional `limits` with `provider`, optional `model`, `remainingPct` and an ISO `fetchedAt`. The tightest fresh window applies. Expired, stale or older-than-15-minute windows are ignored. Unknown quota is `null`. For unpinned choices, 10% or less can shift providers. At 20% or less, the router prefers alternatives within the same provider.
- Eligible models are ranked by role, complexity, family, version, headroom and the provider default. Unrecognized Codex families require a verified default or pin. The result explains its choice and includes only supported thinking options. Codex readers receive suggested read-only sandbox settings. Treat the review-only role as an instruction on other providers and check their actual permissions before delegation.

## Optional outcome ratings

In [Agent Usage → Form](../usage/), record human judgments and copy the recent totals. Review the JSON before sharing it in a chat. Ask the lead to include its `evidence` array in the next preview. No other plugin is required. Without an export, the same task and catalog rules apply.

The router accepts up to 50 rows for exact provider, model and role combinations. Each row includes `firstPass`, `reworked`, `failed` and `updatedAt` from the most recent rating. Duplicate combinations, fewer than five ratings, future timestamps and rows older than 90 days have no effect. Reworked success counts toward the sample size and contributes zero to the numerator.

~~~text
adjustment = round(24 × (firstPass − failed) / (firstPass + reworked + failed + 5))
~~~

A 15-for-15 result adds 18 points, enough to bridge a single 14-point family preference. The adjustment is limited to 24 points in either direction within the same provider and quota tier. The output shows matched counts and identifies the original choice when ratings change a decision. These are local preferences based on human ratings. The planner cannot authenticate a pasted export.

## Data and permissions

The server attaches the chat tool only to marked interactive Codex sessions or sessions with the explicit `otherhours_role=orchestrator` label. It reads profiles and provider capabilities through Paseo. Host discovery can contact configured services, even when selection is limited to Codex. The planner never reads usage logs or other plugins' files. Pasted ratings and tool inputs can appear in chat history. Keep account details, prompts, code and secrets out of them.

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
node --experimental-strip-types --test *.test.mjs
~~~

Read [contributing](../CONTRIBUTING.md), [security reporting](../SECURITY.md) and the [license](LICENSE). This project is maintained independently of Paseo.
