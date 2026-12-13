# Preview server

[Team planner](../README.md), the draft model menu and the marked Codex tool share the model selector in [router.ts](router.ts). [preview.ts](preview.ts) supplies the profiles and catalog for each request. The server stores no plans, ratings or session history.

## Draft model menu

The [`otherhours.suggestions` RPC](../shared/suggestions.ts) accepts only `{}`. It reads profiles once and uses a single discovery pass for all seven tasks. The menu uses the daemon's default catalog and requests missing fields only for Codex. Search text, drafts, session IDs, usage accounts and ratings stay out of this request.

Each suggestion contains a task ID, an exact bare Codex model ID and a reason. Both build tasks use the Builder profile, including complex builds that would begin with Architect in a team plan. The menu omits blocked suggestions, provider paths and aliases. An empty list means no suitable model could be confirmed. The server cannot change a draft or start a worker through this method.

## Screen contract

Use `useRpc(previewRpc)` with the [shared schema](../shared/preview.ts). The `otherhours.preview` method accepts a strict object containing `intent`, `complexity` and optional `ui`, `codexOnly`, `independentReview`, `minContextTokens` and `evidence`. Unknown fields are rejected. The only supported rating input is a bounded array of aggregate rows from the [Form export](../../usage/README.md). Pasted ratings travel to the selected Paseo daemon when previewed.

The handler reads `config.get()` and `providers.waitForReady()` using the daemon's default catalog. If readiness fails, it tries `providers.snapshot()`. It requests missing models or modes only for eligible ready providers. Host discovery may contact configured services. A screen has no agent working directory or cancellation signal. The screen never looks up usage accounts, so `remainingPct` is null for eligible workers.

The output schema restricts the response to the stage plan, the next action and guidance. A worker has either a reason for being blocked or a proposed provider/model and supervised settings. Profile labels in the response are fixed role names. Raw configuration, profile prompts, model labels, provider diagnostics and host errors stay off the wire. A discovery failure produces a blocked plan.

## Marked agent tool

`otherhours_route` additionally accepts `limits`, `unavailable`, `completedStages` and `repairRound`. It checks the current agent's workspace and cancellation signal, so the result can differ from a screen preview. Counters are supplied by the lead. Neither entry point starts, resumes or approves a worker.

Run the [standalone tests](../router.test.mjs) from the plugin directory with `node --experimental-strip-types --test router.test.mjs`. They exercise all three entry points with synthetic profiles and provider snapshots.
