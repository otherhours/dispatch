# Preview server

[Team planner](../README.md) and the marked Codex tool share the pure planner in [router.ts](router.ts). [preview.ts](preview.ts) supplies the profiles and catalog for each request. The server stores no plans, ratings or session history.

## Screen contract

Use `useRpc(previewRpc)` with the [shared schema](../shared/preview.ts). The `otherhours.preview` method accepts a strict object containing `intent`, `complexity` and optional `ui`, `codexOnly`, `independentReview`, `minContextTokens` and `evidence`. Unknown fields are rejected. The only supported rating input is a bounded array of aggregate rows from the [Form export](../../usage/README.md). Pasted ratings travel to the selected Paseo daemon when previewed.

The handler reads `config.get()` and `providers.waitForReady()` using the daemon's default catalog. If readiness fails, it tries `providers.snapshot()`. It requests missing models or modes only for eligible ready providers. Host discovery may contact configured services. A screen has no agent working directory or cancellation signal. The screen never looks up usage accounts, so `remainingPct` is null for eligible workers.

The output schema restricts the response to the stage plan, the next action and guidance. A worker has either a reason for being blocked or a proposed provider/model and supervised settings. Profile labels in the response are fixed role names. Raw configuration, profile prompts, model labels, provider diagnostics and host errors stay off the wire. A discovery failure produces a blocked plan.

## Marked agent tool

`otherhours_route` additionally accepts `limits`, `unavailable`, `completedStages` and `repairRound`. It checks the current agent's workspace and cancellation signal, so the result can differ from a screen preview. Counters are supplied by the lead. Neither entry point starts, resumes or approves a worker.

Run the [standalone tests](../router.test.mjs) from the plugin directory with `node --experimental-strip-types --test router.test.mjs`. They exercise both discovery contexts with synthetic profiles and provider snapshots.
