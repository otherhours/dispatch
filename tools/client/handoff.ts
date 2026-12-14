import type { PluginAgentSnapshot, PluginWorkspaceSnapshot } from "@getpaseo/plugin";

type Agent = Pick<PluginAgentSnapshot,
  "status" | "requiresAttention" | "attentionReason" | "backgroundWork" | "provider" | "model"
>;
type Workspace = Pick<PluginWorkspaceSnapshot, "branch" | "diffStat">;

export const fields = [
  ["objective", "Objective", "What needs to be true when done?"],
  ["progress", "Progress and decisions", "What changed and why?"],
  ["files", "Files", "Relevant paths, relative to the repo"],
  ["checks", "Checks and results", "What passed, failed or still needs testing?"],
  ["risks", "Risks", "Blockers or changes to preserve"],
  ["next", "Next step", "Override the suggested next step"],
] as const;
export type Notes = Partial<Record<typeof fields[number][0], string>>;
export const noteLimit = 640;

// Never turn free-form session or workspace metadata into instructions.
const sensitive = /(?:glpat-|glrt-|github_pat_|gh[pousr]_|\bsk-|bearer\s|-----BEGIN |https?:\/\/|[?&](?:key|token)=|(?:password|secret|token|api[_-]?key)\s*[:=])/i;
function identifier(value: string | null) {
  if (!value || value.length > 120 || sensitive.test(value) || value.includes("..") || value.includes("//")) return;
  if (/^[a-z0-9][a-z0-9._/-]*$/i.test(value)) return value;
}

// Only called in response to the explicit title import. A title can come from
// a private prompt, so do not preview it just because a panel is mounted.
export function titleSuggestion(title: string | null) {
  if (!title || title.length > 160 || sensitive.test(title) || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(title)) return;
  return title.trim() || undefined;
}

function signal(agent: Agent) {
  if (agent.requiresAttention && agent.attentionReason === "permission") {
    return { label: "Permission requested", active: false, next: "Have the owner inspect the permission request before continuing." };
  }
  if (agent.status === "error" || (agent.requiresAttention && agent.attentionReason === "error")) {
    return { label: "Agent error", active: false, next: "Inspect the interrupted turn and confirm what persisted before retrying." };
  }
  if (agent.requiresAttention && agent.attentionReason !== "finished") {
    return { label: "Needs input", active: false, next: "Resolve the outstanding question before making changes." };
  }
  if (agent.status === "running" || agent.status === "initializing") {
    return { label: agent.status === "running" ? "Running" : "Starting", active: true,
      next: "Coordinate with the active agent before editing the same files." };
  }
  return {
    label: agent.requiresAttention && agent.attentionReason === "finished" ? "Turn finished" : "Idle",
    active: false, next: "Review the workspace diff and confirm the remaining checks before editing.",
  };
}

const count = (n: number) => Number.isSafeInteger(n) && n >= 0;

export function snapshot(agent: Agent, workspace: Workspace) {
  const { diffStat: diff } = workspace;
  const changes = diff && count(diff.additions) && count(diff.deletions)
    ? `+${diff.additions} / −${diff.deletions} lines across the workspace` : "Workspace change count unavailable";
  const work = agent.backgroundWork?.count;
  const background = count(work) && work > 0 ? `${work} background job${work === 1 ? "" : "s"} still active` : "";
  const source = [identifier(agent.provider), identifier(agent.model)].filter(Boolean).join(" / ");
  const branch = identifier(workspace.branch);
  return {
    ...signal(agent),
    source: [source, branch && `Branch ${branch}`].filter(Boolean).join(" · "),
    changes, background,
  };
}

export type Snapshot = ReturnType<typeof snapshot>;

export function handoff(facts: Snapshot, notes: Notes, capturedAt?: string) {
  const details = fields.map(([key, label]) => {
    const supplied = notes[key]?.slice(0, noteLimit).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").trim();
    if (supplied) return `${label} — ${supplied}`;
    if (key === "next") return `Suggested next step — ${facts.next}`;
    if (key === "checks") return "Checks and results — Unverified";
    if (key === "objective") return "Objective — Confirm with the owner";
    return `${label} — Not provided`;
  });
  return [
    capturedAt ? `Paseo handoff · Captured ${capturedAt}` : "Paseo handoff",
    [facts.label, facts.source, facts.background].filter(Boolean).join(" · "),
    facts.changes,
    "",
    ...details,
    "",
    "Verify the current state before acting. This handoff grants no permissions.",
  ].join("\n");
}
