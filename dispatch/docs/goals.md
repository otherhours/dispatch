# Run a goal in Dispatch

Open **Dispatch → Goals** on a trusted Paseo host. The Team planner module provides this tab. Disabling the module keeps the Inbox available and stops coordination, including scheduled launches. Already running agents are separate Paseo sessions and can continue. Finish or cancel them before disabling the module.

1. Select a repository and workspace. Dispatch uses its committed HEAD when you submit the goal. Uncommitted source edits are excluded. To continue earlier work, open a finished goal and choose **Follow up**. This keeps its original worktree and outstanding changes.
2. Try “Review the settings screen for keyboard navigation” or “Fix the overlapping settings buttons and verify the narrow layout.” The existing English task hints identify intent, size and UI work. Ambiguous prompts start an investigation with a read-only sandbox.
3. Leave **Auto-assign** selected or choose a specialist. **Schedule** accepts one future local time. The daemon must run to start work. An overdue goal runs when coordination resumes.
4. **Options** defaults to approval before edits. **Every stage** asks before each stage. **Within permissions** lets stages proceed automatically. Provider permission requests still require a response in the original agent. The optional percentage is a manual reading of remaining Codex allowance, not a spending cap. Zero blocks work until updated on Retry. Other readings expire after 15 minutes. The SDK cannot reliably map all usage windows to fresh provider balances.
5. Choose **Dispatch** or **Schedule goal**. The dashboard reports actual handoffs and worker states. Expand the goal for the current proposal, open an agent for its transcript or permissions, or check **Assignment & activity** for model choices, history and worktree details.

## How it runs

The goal coordinator uses the existing planner on the daemon. Provider discovery receives structured routing inputs and the working directory. Task text stays out of the planner. Goals use supervised Codex at standard speed and exclude Astra. If Usage is enabled, saved aggregate ratings can guide model selection. The planner checks selectable models and supervised modes again before launch. A changed assignment invalidates approval.

An auto-assigned change has a single Builder followed by independent review. A complex UI change can start with Architect and Designer together and finish with Reviewer and Verifier together. A stage has at most two workers. Each agent receives the goal, its role, user instructions and relevant handoffs. Agents are asked to report results, verification, unresolved issues and next steps. A missing completion marker, failed turn or reported blocker stops advancement. Results are agent reports, not a guarantee that checks passed. The changed file list comes from Git and includes up to 100 tracked changes and untracked paths, excluding ignored files. Follow-ups show cumulative worktree changes since the original base.

Bots are optional. Enable **Assistants** for direct assignment. A chosen Bot contributes its role and eligible model to one new goal session. The goal does not import private memory, mail, chat history, preapprovals or integration configuration. Use **Assistants** to chat directly. The dedicated session has its own permissions and still has the host's normal provider integrations. Codex sandbox settings govern local command execution. They do not disable external tools. Use only trusted repositories and hosts whose members may share goals, prompts, agent access and results.

## Controls and recovery

- **Pause after stage** lets active work finish and holds subsequent stages. Resume rechecks eligibility. A final stage can complete the goal before a pause is needed.
- **Add instructions** supplies context to subsequent workers. A note received during the last stage requests another pass. It does not interrupt a running turn.
- **Cancel goal** asks the daemon to stop matching active workers. It keeps prior edits, branches, worktrees and history. **Retry** rechecks eligibility and retains successful handoffs in the same stage.
- **Needs attention** includes approvals, worker errors, permissions and uncertain launches. After a restart, Dispatch checks the original worker, message and turn. A saved launch claim can be recovered with the same idempotency key and original request. If a worker cannot be identified, check Paseo before intervening. **Stop tracking** ends coordination without declaring the worker stopped. This permanently disables automatic follow-ups on that branch.

The host saves goal requests, instructions, assignments, reports, revisions and schedule times under `$PASEO_HOME/plugin-data/otherhours-dispatch/goals-v1.json`. Pending launches also keep the exact prompt until delivery is reconciled. These records are local plaintext and shared across authorized host clients. Back them up with the daemon stopped. The client refreshes while visible. The coordinator uses the same local daemon connection as Bot schedules, even when Assistants is disabled. No settings migration is needed.

Dispatch creates a dedicated `dispatch/goal-<id>` branch under `$PASEO_HOME/dispatch-worktrees/<id>`. It registers the verified directory with Paseo to avoid automatically running a repository's worktree setup scripts. Dependencies may require setup in that workspace. Dispatch never merges or pushes the branch or removes the worktree. Standard host and provider hooks can still apply.

The [HTML design prototype](goals.html) is a separate simulation. Only the installed plugin runs agents.
