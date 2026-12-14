# Preview server

[Team planner](../../docs/orchestrator.md), the draft model menu and the marked Codex tool share the model selector in [router.ts](router.ts). [preview.ts](preview.ts) supplies the profiles and catalog for each request. The planner stores no plans or session history. Usage owns saved ratings and exposes aggregates through `dispatch.ratings` on demand.

## Draft model menu

The [`otherhours.suggestions` RPC](../../shared/orchestrator/suggestions.ts) accepts only `{}`. It reads profiles once and uses a single discovery pass for all seven tasks. The menu uses the daemon's default catalog and requests missing fields only for Codex. Search text, drafts, session IDs, usage accounts and ratings stay out of this request.

Each suggestion contains a task ID, an exact bare Codex model ID and a reason. Both build tasks use the Builder profile, including complex builds that would begin with Architect in a team plan. The menu omits blocked suggestions, provider paths and aliases. An empty list means no suitable model could be confirmed. The server cannot change a draft or start a worker through this method.

## Screen contract

Use `useRpc(previewRpc)` with the [shared schema](../../shared/orchestrator/preview.ts). The `otherhours.preview` method accepts a strict object containing `intent`, `complexity` and optional `ui`, `codexOnly`, `independentReview`, `minContextTokens`, `limits` and `evidence`. Unknown fields are rejected. The only supported rating input is a bounded array of aggregate rows from the [Form export](../../../usage/README.md). Pasted ratings travel to the selected Paseo daemon when previewed.

The handler reads `config.get()` and `providers.waitForReady()` using the daemon's default catalog. If readiness fails, it tries `providers.snapshot()`. It requests missing models or modes only for eligible ready providers. Host discovery may contact configured services. A screen has no agent working directory or cancellation signal. The screen never looks up usage accounts. Without a fresh budget, each worker's `remainingPct` is null.

**Add budget** accepts one whole percentage from 0 to 100 per enabled provider. Enter the lowest current percentage across subscription windows that apply to all models on that provider. Each `limits` entry includes a provider, `remainingPct` and a UTC `fetchedAt` set when the number was typed. The planner sends those fields to the selected daemon only on preview and includes them in the explicit copy action. Each reading expires after 15 minutes. Clear it sooner if the subscription resets or the active account changes. Codex-only previews omit Antigravity readings.

The plugin API in Paseo 0.21.3 exposes a legacy usage list that can substitute a source ID for a provider ID and omit individual measurement times. The planner therefore uses manual entries. It never infers subscription balances from token counts, charges or account labels.

The output schema restricts the response to the stage plan, the next action and guidance. A worker has either a reason for being blocked or a proposed provider/model and supervised settings. Profile labels in the response are fixed role names. Raw configuration, profile prompts, model labels, provider diagnostics and host errors stay off the wire. A discovery failure produces a blocked plan.

## Marked agent tool

`otherhours_route` also accepts model-specific `limits` with reset times and stale flags, plus `unavailable`, `completedStages` and `repairRound`. It checks the current agent's workspace and cancellation signal, so the result can differ from a screen preview. Counters are supplied by the lead. Neither entry point starts, resumes or approves a worker.

Run the [standalone tests](../../tests/orchestrator/router.test.mjs) from the plugin directory with `node --experimental-strip-types --test *.test.mjs`. They exercise all three entry points with synthetic profiles and provider snapshots.
