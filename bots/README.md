# Dispatch · Assistants

[Install Dispatch](../dispatch/) and enable Assistants in Modules. Open **Assistants → +** and start with a blank profile or an editable PM, Architect, Engineer, Reviewer, Security or Librarian template. Templates supply a name, instructions and a delegation note. Choose the provider, model and permissions yourself. Only **Create** saves the draft.

Create a personal assistant in the sidebar. Configure its role and review permissions before enabling tools, scheduled tasks or integrations. The Apple Apps bridge is excluded from this edition.

## Let a project chat lead

1. With Assistants enabled, open a regular project chat. Choose **Project team** in Command Center.
2. Turn on **Automatic delegation** and select **Save team**. Architect and Reviewer are ready to use with the lead's model. You can add a shared brief, include local bots with unique names and delegation notes, and mark a preferred specialist for matching work.
3. Start a fresh chat or reload the agent in that project. Try “Investigate why the tests time out, propose a fix and get a second opinion on the risks.”

The agent decides when independent help would be useful. It can ask multiple specialists to investigate, plan or review. The lead owns edits, verification and the final reply. Open a handoff receipt to inspect a run. Findings and failures return to the originating conversation. The Dispatch board still shows active sessions. Say “work alone” for a single request. Explicit `@Name.bot` handoffs still use the personal bot chat workflow.

The project setting starts off and applies across workspaces of the same project on this host. Turning it off stops new team assignments, while runs already started can finish. Counts reflect completed and failed first turns, regardless of whether you accepted the answer.

Each run uses the current project workspace. The lead sees the brief and selected specialists' names, delegation notes, preferences and counts. A specialist's provider receives the task, brief and role, and may read project files. Check those before including a local bot. Its configured model or host profile may use a different provider and consume additional quota. Dispatch leaves private bot memory, tools, mail and integrations out of the handoff. It requests a planning or read-only mode and leaves work with the lead if the provider lacks a supported mode. Permission enforcement depends on the provider.

## Data and permissions

**Automatic memory extraction starts off on a fresh installation.** Enabling it can send up to 2,000 characters each from a user message and reply, plus up to five memory summaries, to a background agent. The chat provider is required by default. Disabling that restriction permits another configured provider to receive this material. The optional migration helper resets extraction consent. Check both switches before sending a message. Manual memory, chat, mail, configured services and scheduled tasks operate separately. Runtime dependencies install from npm.

## Copy one memory to another bot

Open a saved entry in **Memory**, choose **Copy to another bot**, select a bot on the same host, and review the details before pressing **Copy memory**. Both bots must have memory enabled. The optional project tag helps with search. The recipient can use this memory across all its projects, including in scheduled tasks and prompts sent to its AI provider. Check the text and tag for secrets yourself. The copy action blocks some common credential formats and makes no AI request.

The recipient gets an independent, unpinned entry with the reviewed text, category, expiry and any new project tag. Its summaries are regenerated locally. The source bot’s name appears in settings. Old tags, custom summaries, entities, access records and history stay with the original. Matching text, including archived or expired entries, prevents a duplicate. To undo, archive the copy in the recipient’s **Memory** tab and delete it from the archive if needed. Changes and deletions never sync between bots.

## Source and attribution

Otherhours maintains this independent adaptation of [zwmmm's paseo-bots-plugin 0.5.0](https://github.com/zwmmm/paseo-bots-plugin/tree/8c272ae07ba2d1fd5ae40334363116d6cbb8055c). The original MIT license and bundled notices are retained. [UPSTREAM.json](UPSTREAM.json) records the exact base. The differences described above apply to this edition. Promotional images, standalone artwork and screenshots are excluded.

The React Native components retain their [separate license](../dispatch/client/bots/rnr/LICENSE).
