import { randomUUID } from "node:crypto";
import { z } from "zod";
import { goal, lane, type GoalAction, type GoalRequest } from "../../shared/goals.ts";
import { suggestTask } from "../../shared/orchestrator/task-intent.ts";
import { GoalError } from "./plan.ts";
import { pending } from "./worker.ts";

// Only these additional fields are private to the host. The public schema strips them at the RPC boundary.
export const record = goal.extend({
  version: z.literal(1), key: z.string(), source: z.string(), target: z.string().optional(),
  approved: z.string().optional(), sentNotes: z.number().int(), offset: z.number().int(),
  hold: z.enum(["pausing", "cancelling"]).optional(),
  requests: z.record(z.string(), z.string()).default({}),
  botDigest: z.string().optional(), budgetAt: z.number().optional(),
});
export type RecordState = z.infer<typeof record>;

export function start(input: GoalRequest, workspace: { name: string; repo: string; base: string; source: string },
  botName?: string, previous?: RecordState): RecordState {
  const id = randomUUID();
  const suggestion = suggestTask(input.text) ?? { intent: "investigate", complexity: "standard", ui: false };
  const now = Date.now();
  return record.parse({
    ...input, ...workspace, ...suggestion, id, version: 1, revision: 1, botName, created: now, updated: now,
    branch: previous?.branch ?? "dispatch/goal-" + id, directory: previous?.directory, target: previous?.target,
    status: input.at ? "scheduled" : "queued", budgetAt: now,
    activity: [input.at ? "Scheduled by user" : "Goal received"], index: 0, offset: 0, stages: [], notes: [], sentNotes: 0,
  });
}

export function sign(g: RecordState) {
  const stage = g.stages[g.index];
  return JSON.stringify([g.index, g.notes.length, g.botDigest, stage.map(a => [a.name, a.provider, a.thinking, a.write])]);
}
export function needsApproval(g: RecordState) {
  return (g.policy === "stage" || (g.policy === "edits" && g.stages[g.index].some(a => a.write))) && g.approved !== sign(g);
}

export function control(g: RecordState, input: GoalAction) {
  if (g.revision !== input.revision) throw new GoalError("The goal changed. Review its current state and try again.");
  const stage = g.stages[g.index] ?? [];
  const running = stage.some(pending);
  const { action, note } = input;
  if (lane(g.status) === 3) throw new GoalError("This goal has ended.");
  if (action === "detach" && g.status === "uncertain" &&
      stage.every(a => !pending(a) || a.state === "unknown")) {
    g.status = "detached";
    g.issue = "Tracking stopped. A worker may still be active. Check Paseo before using this worktree.";
    g.requests = {};
  } else if (action === "cancel") {
    delete g.hold;
    g.status = running ? "cancelling" : "cancelled";
    delete g.issue;
  } else if (action === "pause" && ["running", "queued", "permission"].includes(g.status)) {
    g.status = running ? "pausing" : "paused";
  } else if (action === "resume" && g.status === "paused") {
    g.status = "queued";
  } else if (action === "now" && g.status === "scheduled") {
    g.status = "queued";
  } else if (action === "approve" && g.status === "approval") {
    g.approved = sign(g);
    g.status = "queued";
  } else if (action === "retry" && g.status === "failed" && !running) {
    if (input.budget !== undefined) { g.budget = input.budget; g.budgetAt = Date.now(); }
    for (const a of stage) {
      if (a.state !== "failed") continue;
      (g.attempts ??= []).push({ ...a });
      g.activity.push(a.name + " · " + (a.error ?? "failed") + (a.agent ? " · " + a.agent : ""));
      a.state = "waiting";
      delete a.agent; delete a.message; delete a.started; delete a.error; delete a.report;
    }
    delete g.issue;
    delete g.approved;
    g.status = "queued";
  } else if (action === "note" && note && g.notes.length < 12 && g.status !== "cancelling") {
    g.notes.push(note);
    delete g.approved;
  } else {
    throw new GoalError("This action is unavailable in the current stage.");
  }
  g.activity.push(new Date().toISOString() + " · " + action);
}

export function reconcile(g: RecordState) {
  const stage = g.stages[g.index];
  if (g.hold) { g.status = g.hold; delete g.hold; }
  if (stage.some(pending)) {
    // A missing launch cannot be called stopped. Surface uncertainty and keep the
    // original hold in force in case the daemon later confirms a live worker.
    if (g.status === "cancelling" || g.status === "pausing") {
      if (stage.some(a => a.state === "unknown")) {
        g.hold = g.status;
        g.status = "uncertain";
      }
      return;
    }
    if (stage.some(a => a.state === "unknown")) g.status = "uncertain";
    else if (stage.some(a => a.state === "permission")) g.status = "permission";
    else g.status = "running";
    return;
  }
  if (g.status === "cancelling") { g.status = "cancelled"; return; }
  if (stage.some(a => a.state === "failed")) {
    g.status = "failed";
    g.issue = stage.find(a => a.error)?.error;
    return;
  }
  if (!stage.every(a => a.state === "finished")) return;
  g.activity.push("Received " + stage.map(a => a.name).join(" + ") + " handoff");
  g.index++;
  delete g.approved;
  if (g.index === g.stages.length) {
    if (g.notes.length === g.sentNotes) { g.status = "completed"; return; }
    // A note during the last stage still needs a new turn. Never inject it into an unrelated conversation.
    g.offset = g.index;
  }
  g.status = g.status === "pausing" ? "paused" : "queued";
}
