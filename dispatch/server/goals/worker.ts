import { setTimeout as delay } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import type { PaseoApi } from "@getpaseo/client";
import type { Assignment, Goal } from "../../shared/goals.ts";
import { eventTurnError, findEventRunTurn } from "../bots/event-results.ts";
import { readScheduleReportText } from "../bots/schedule-reports.ts";

export type Connection = { paseo: PaseoApi; cancel: (agent: string) => Promise<void> };
export function claim(a: Assignment) {
  Object.assign(a, { agent: randomUUID(), message: randomUUID(), started: Date.now(), state: "starting" });
}

export async function launch(paseo: PaseoApi, workspace: string, g: Goal, a: Assignment, prompt: string) {
  let rejected = false;
  const deadline = new AbortController();
  try {
    const handle = await Promise.race([paseo.workspaces.ref(workspace).agents.create({
      agentId: a.agent!, clientMessageId: a.message!, idempotencyKey: "dispatch:" + a.agent,
      title: "Dispatch · " + a.name, metadata: { dispatchGoal: g.id },
      config: {
        provider: a.provider, modeId: "auto", thinkingOptionId: a.thinking,
        options: { sandbox_mode: a.write ? "workspace-write" : "read-only", approval_policy: "on-request", service_tier: "default" },
      },
      prompt,
      onEvent: event => { if (event.phase === "failed" && !event.outcomeUnknown) rejected = true; },
    }), delay(30000, null, { signal: deadline.signal, ref: false })]);
    if (handle?.id === a.agent) a.state = "running";
  } catch {
    if (rejected) {
      a.state = "failed";
      a.error = "Paseo rejected the agent launch. Check model access and permissions.";
    }
    // The caller reconciles an ambiguous create using only its original receipt and message IDs.
  } finally { deadline.abort(); }
}

export const pending = (a: Assignment) => ["starting", "running", "permission", "unknown"].includes(a.state);

export async function observe({ paseo, cancel }: Connection, g: Goal & { target?: string; hold?: string }, a: Assignment, terminal?: { turn: string; kind: string }) {
  const handle = paseo.agents.ref(a.agent!);
  const agent = (await handle.refresh())?.agent;
  const recent = Date.now() - a.started! < 60000;
  if (!agent && recent) return;
  if (!agent || agent.id !== a.agent || agent.metadata?.dispatchGoal !== g.id || agent.cwd !== g.directory || (g.target && agent.workspaceId !== g.target)) {
    a.state = "unknown";
    a.error = "Unable to confirm worker identity. Check the original session before taking further action.";
    return;
  }
  const cancelling = (g.hold ?? g.status) === "cancelling";
  delete a.error;
  if (cancelling && (agent.activeTurn || agent.pendingPermissions.length || agent.backgroundWork?.count || agent.status === "running")) {
    const current = await findEventRunTurn(handle.timeline, a.message!);
    if (!current?.isLatest || (agent.activeTurn && current.id !== agent.activeTurn.turnId)) {
      a.state = "unknown";
      a.error = "The active session does not match this goal. Check the agent before stopping it.";
      return;
    }
  }
  if (agent.backgroundWork?.count && (!agent.pendingPermissions.length || cancelling)) {
    if (cancelling) {
      for (const item of await handle.backgroundWork.list()) await handle.backgroundWork.stop(item);
    }
    a.state = "running";
    return;
  }
  const busy = agent.activeTurn || ["initializing", "running"].includes(agent.status) || agent.pendingPermissions.length;
  if (busy) {
    a.state = agent.pendingPermissions.length ? "permission" : "running";
    if (cancelling) await cancel(agent.id);
    return;
  }
  if (cancelling) { a.state = "stopped"; return; }
  const turn = await findEventRunTurn(handle.timeline, a.message!);
  if (!turn && recent && !agent.lastError && agent.status !== "error") return;
  if (agent.status !== "idle" || agent.archivedAt || agent.lastError || agent.attentionReason === "error" ||
      (terminal && terminal.turn === turn?.id && terminal.kind !== "completed") || eventTurnError(turn) || turn?.entries.some(e => e.item.type === "error")) {
    a.state = "failed";
    a.error = "The turn stopped or failed. Open the agent for details.";
    return;
  }
  if (!turn?.isLatest) {
    a.state = "unknown"; a.error = "Could not match the latest turn to this goal."; return;
  }
  // Paseo can prefix the final message with a Markdown divider after tool calls.
  const text = (await readScheduleReportText(handle.timeline, turn.id, { requireTurn: true }))
    .trim().replace(/^---\s+/, "").replace(/^\*\*(DONE|BLOCKED):\*\*/i, "$1:");
  if (!text && recent) return;
  a.report = text.slice(0, 6000) + (text.length > 6000 ? "… (open agent for full report)" : "");
  if (!/^DONE:\s*\S/i.test(text)) {
    a.state = "failed"; a.error = /^BLOCKED:/i.test(text) ? "Worker reported a blocker." : "No confirmed handoff. Review the agent before retrying.";
  } else {
    a.state = "finished"; delete a.error;
  }
}
