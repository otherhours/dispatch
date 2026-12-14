# Paseo commands for Raycast

| Script Command | What happens when you run it |
| --- | --- |
| **Copy Paseo Review** | Enter a project alias to copy a review draft for the committed changes. The result shows the short HEAD and path count. |
| **Paseo Attention** | See counts of pending permissions, errors, running, idle and starting agents on your local Paseo host. |

## Setup

1. Use macOS, Raycast, Git and Node 22.18 or newer in the Node 22 line. Attention also needs the Paseo CLI and a running local daemon. The [launcher](lib/run) searches standard Homebrew, system, local user, mise Node 22 and Paseo app locations.
2. Keep this directory and the sibling [review helper](../review/README.md) together in a trusted checkout. Run `chmod +x raycast/paseo-*.sh` from the repository root if your download lost executable permissions.
3. In Raycast Settings, open **Extensions → Script Commands → Add Script Directory** and select this `raycast` folder. Optionally assign a hotkey to **Paseo Attention**.
4. To enable **Copy Paseo Review**, create `~/.config/paseo-raycast/projects.json` in your home directory. Use `mkdir -p ~/.config/paseo-raycast` if needed. Replace these placeholders with your trusted local worktree roots.

```json
[
  { "alias": "app", "repo": "~/src/My App" },
  { "alias": "docs", "repo": "~/src/docs", "base": "main" }
]
```

Use a regular UTF-8 file that you own. Keep it under 8 KiB and run `chmod 600 ~/.config/paseo-raycast/projects.json`. Up to 32 aliases are supported. Use 1–40 letters or digits in ASCII, with hyphens or underscores after the first character. Aliases are case-sensitive. Paths must start with `/` or `~/`. Use a local branch, remote-tracking ref or full commit ID for the base. The default is `origin/main`. Ensure the ref already exists locally. The command never fetches.

## Review a change

Run **Copy Paseo Review**, enter `app` and verify the commit shown. Open a Paseo session for that same checkout, paste, read the draft and decide whether to send it. The draft contains commit IDs, totals, local checks and instructions to stop if HEAD changed. It excludes source text, paths, session names and uncommitted changes. No committed changes means the clipboard stays untouched.

Only use checkouts whose Git configuration and local tools you trust. Clipboard history and sync may retain drafts. Sending a draft yourself can give your selected provider access to private code through the agent.

## Check attention

Run **Paseo Attention** without arguments. It asks `paseo ls --global` and, for active sessions, `paseo permit ls` for JSON using the default loopback endpoint `127.0.0.1:6767`. Other ports and remote hosts are unsupported. This covers all projects on that daemon, independently of the review allowlist. Counts exclude closed, archived and background sessions. Permissions count individual requests and can overlap with running agents. The two reads may capture slightly different moments.

If permissions show **unknown**, open Paseo to check. The commands omit raw CLI output and diagnostics, never resolve permissions and never start a review with a provider. Neither command runs on a schedule.

## Test

From the repository root, run `node --test raycast/*.test.mjs` on Linux or macOS with Bash, Git and Node. The tests use a temporary home, disposable Git worktree, fake Paseo CLI and in-memory clipboard substitute.
