import { execFile } from "node:child_process";
import { lstat, mkdir, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { PaseoApi, PaseoWorkspace } from "@getpaseo/client";

const exec = promisify(execFile);
async function git(cwd: string, ...args: string[]) {
  const { stdout } = await exec("git", ["-c", "core.hooksPath=/dev/null", ...args], {
    cwd, timeout: 30000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" },
  });
  return stdout.trimEnd();
}

export async function sources(paseo: PaseoApi) {
  const rows: PaseoWorkspace[] = [];
  let cursor: string | undefined;
  do {
    const page = await paseo.workspaces.list({ page: { limit: 100, cursor } });
    rows.push(...page.entries.filter(w => w.projectKind === "git" && !w.background && !w.internal &&
      !w.archivingAt && w.workspaceDirectory && !w.metadata?.dispatchGoal));
    cursor = page.pageInfo.nextCursor ?? undefined;
  } while (cursor);
  return rows;
}

export function describe(w: PaseoWorkspace) {
  return { id: w.id, name: w.title || w.name, repo: w.projectCustomName || w.projectDisplayName, project: w.projectId };
}

// Bind the goal to a committed snapshot. Never accept a path or ref from the client.
export async function snapshot(w: PaseoWorkspace) {
  const source = await realpath(w.workspaceDirectory!);
  const root = await realpath(await git(source, "rev-parse", "--show-toplevel"));
  const base = await git(root, "rev-parse", "--verify", "HEAD^{commit}");
  if (!/^[0-9a-f]{40,64}$/.test(base)) throw new Error("Missing base");
  return { source: root, base };
}

type Tree = { source: string; base: string; branch: string; id: string; directory?: string };
export async function ensureTree(parent: string, g: Tree) {
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const path = join(await realpath(parent), g.id);
  if (g.directory && path !== g.directory) throw new Error("Unexpected path");
  const existing = await lstat(path).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== "ENOENT") throw e;
  });
  if (!existing) {
    if (g.directory) throw new Error("Worktree missing");
    await git(g.source, "worktree", "add", "-b", g.branch, path, g.base);
  }
  if (await realpath(path) !== path || await git(path, "rev-parse", "--show-toplevel") !== path ||
      await git(path, "symbolic-ref", "--short", "HEAD") !== g.branch ||
      await realpath(resolve(path, await git(path, "rev-parse", "--git-common-dir"))) !==
      await realpath(resolve(g.source, await git(g.source, "rev-parse", "--git-common-dir")))) {
    throw new Error("Worktree mismatch");
  }
  await git(path, "merge-base", "--is-ancestor", g.base, "HEAD");
  return path;
}

export async function changes(g: Tree) {
  if (!g.directory) return;
  const files = await git(g.directory, "diff", "--no-ext-diff", "--name-only", "-z", g.base, "--");
  const added = await git(g.directory, "ls-files", "--others", "--exclude-standard", "-z");
  return [...new Set([...files.split("\0"), ...added.split("\0")].filter(Boolean))].slice(0, 100);
}
