# Dispatch · Usage and ratings

[Install Dispatch](../dispatch/) and enable Usage and ratings in Modules. **Team planner → Load saved ratings** reads aggregate results on the same host. You can inspect them before previewing or copying.

Open Agent Usage to compare token totals, estimates and budgets across local sessions. Start with local data. Add an SSH host only if you want remote collection.

## Rate a task in Model form

Open **Dispatch → Ratings** or search for **Agent Usage · Model form** in Command Center.

For a shortcut, open Command Center with an agent active and select **Rate this agent**. This starts a fresh result and fills in the supported provider and valid model ID when available. Check both fields. Unknown providers require a manual choice. You always choose the role and outcome before saving. The screen URL may contain the provider, model ID and an incrementing command counter. The command leaves out the agent ID, project and chat content.

1. Choose **Record result** after you review a completed task. Pick the provider and its exact model ID. Select a suggested model from this host's last 30 days or enter the ID yourself. Leave private details out of model IDs.
2. Choose the role the model performed. Use **First pass** for work you accepted immediately, **Reworked** for work accepted after corrections, or **Failed** for work you rejected. Choose **Save result** once per task.
3. Use **Compare** to filter by role. Each row shows one provider, model and role. The accepted percentage counts both first passes and reworked successes. Small samples have fewer than five ratings. When available, the 30-day token and cost figures cover the whole model on this host across roles. This excludes every SSH collector, even one named `local`. Per-task cost and duration cannot be inferred from manual ratings.
4. Use **History** to remove a mistake or clear the log. Both actions require confirmation.

### Share optional evidence with Orchestrator

Open **Export** to review the JSON, then choose **Copy for Orchestrator**. This includes up to 50 recent Codex and Antigravity groups across all roles, even when Compare is filtered. Each group includes only the provider, model ID, role, three outcome counts and the latest rating timestamp. At least five ratings for the same provider, model and role are needed to influence a routing preview.

Sharing is manual. Pasting into a chat shares the JSON with that chat's provider. In a [marked Orchestrator session](../dispatch/docs/orchestrator.md), paste the JSON with a request like the following.

> Use the attached evidence in otherhours_route to preview a standard code change. Explain whether ratings affected your choice. Please wait for my approval before starting any workers.

## Data and permissions

**The rating log is shared by everyone with Agent Usage access on the daemon host.** They can read, add and delete ratings. Each rating stores a random ID, a timestamp, the provider, the model ID, the role and the chosen outcome. The log has no task text or session identifiers. A revision token prevents a stale confirmation from overwriting a newer edit. The daemon stores up to 1,000 ratings in `$PASEO_HOME/plugin-data/agent-usage-plugin/task-ratings.json`. It removes ratings older than 90 days the next time the log is read or changed. This limit is independent of usage archive settings.

The daemon reads supported local agent logs and databases. The scanner omits prompt-derived titles. Project names, session identifiers and usage totals remain. Archived totals for deleted logs expire after 90 days by default. An explicit zero means unlimited retention. Registry polling is disabled. Remote collection runs a collector over SSH and can save an incremental cache on the remote host. Prefer keys. Password configuration can persist credentials in hosts.json on the daemon host. Keep it private. The settings editor shows configured password commands, so keep credentials in a local credential manager and reference the helper by name. If a helper fails, check its executable path and permissions on the daemon host. Agent Usage suppresses command text and raw diagnostics in connection errors.

## Source and attribution

Otherhours maintains this independent adaptation of [CasonMo's paseo-agent-usage 0.9.1](https://github.com/CasonMo/paseo-agent-usage/tree/609903de7466d7d68c5f97a9e60d4a51769f5a25). The original MIT license and bundled notices are retained. [UPSTREAM.json](UPSTREAM.json) records the exact base. The differences described above apply to this edition. Promotional images, standalone artwork and screenshots are excluded.
