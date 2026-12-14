# Independent branch review

Compare a committed branch with a local base and prepare a second opinion for Paseo. This optional command runs on macOS or Linux with Git and Node 22.18 or later. It needs no npm install, plugin registration or GitLab credentials.

## Start locally

From the collection root, point the command at the root of a trusted worktree. Choose the target branch as it exists locally. Refresh your remote-tracking branch first if needed.

~~~sh
node review/review.mjs --repo ../example --base origin/main
~~~

To check a merge request from Dispatch, check out its source branch and supply its full current head SHA with `--expect-head`. A mismatched checkout stops the review. The command never fetches branches or contacts GitLab. It cannot tell whether the remote has advanced.

The preflight compares the one common merge base with HEAD. It counts added and deleted lines and binary changes, checks for whitespace errors and conflict markers, and highlights changes to automation, dependencies and source without apparent test additions. Renames count as a deletion and an addition. Dirty files are flagged and excluded. The test check uses file names and lines added, so ask the reviewer to assess actual coverage.

Copy the displayed request into a new read-only Paseo session with the same repository. It includes the comparison commits, counts and review priorities. Paths, patch contents, Git diagnostics and commit messages stay out of the generated request. The prompt asks for a file and line, impact, evidence and a regression test for each concrete finding.

## Optional Codex pass

With a clean worktree, use your local Codex login for a separate review. Set `MR_HEAD` to the full lowercase SHA you verified in Dispatch or GitLab.

~~~sh
node review/review.mjs --repo ../example --base origin/main --expect-head "$MR_HEAD" --codex
~~~

The CLI displays the request and waits for you to type `REVIEW` in an interactive terminal. Return cancels. The preflight runs again before launch and after completion to reject a changed base, head or dirty worktree. The command runs Codex with a read-only shell sandbox, no approval escalations and an ephemeral session. It sends the request over stdin and prints the final response locally. It never posts, approves or merges a review.

**Codex can read local files and send code and context to its configured provider.** The review can use subscription quota or incur charges. Review your checkout, CLI configuration, hooks and connected tools first. The shell sandbox does not isolate integrations, prevent reads of ignored files or control provider retention. Treat the response as potentially private. This command passes only PATH, HOME, CODEX_HOME, LANG and TMPDIR from the shell. A setup that relies on an API key in the shell environment may fail.

## Automation and tests

`--json` is local only. The output includes `head`, `base`, `mergeBase`, counts for `files`, `additions`, `deletions` and `binary`, a `checks` array of IDs and summaries, and the paste-ready `request`. The request is null for an empty comparison. A successful exit means the command completed. Check the report for concerns. Failure to inspect the repository or complete an approved review exits with status 1.

Each Git operation has a ten-second timeout and a 1 MiB output cap. Diffs over 5,000 changed paths fail closed. Codex has a ten-minute timeout and a 128 KiB output cap.

Run the fixture tests from the collection root. They use throwaway repositories and a fake Codex executable.

~~~sh
node --test review/*.test.mjs
~~~
