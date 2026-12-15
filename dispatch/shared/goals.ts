import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { complexities, intents } from "./orchestrator/routing.ts";
import { taskLengthLimit } from "./orchestrator/task-intent.ts";

const id = z.string().min(1).max(512);
const timestamp = z.number().int().nonnegative().max(8640000000000000);
export const policyNames = { edits: "Before edits", stage: "Every stage", auto: "Within permissions" };
export const goalRequest = z.strictObject({
  key: z.string().regex(/^[a-zA-Z0-9_-]{12,100}$/),
  workspace: id,
  text: z.string().trim().min(1).max(taskLengthLimit),
  policy: z.enum(["edits", "stage", "auto"]),
  bot: id.optional(),
  at: timestamp.optional(),
  budget: z.number().int().min(0).max(100).optional(),
  follow: z.uuid().optional(),
});
export const assignment = z.object({
  name: z.string(), provider: z.string(), reason: z.string(), write: z.boolean(),
  task: z.string(), thinking: z.string().optional(),
  state: z.enum(["waiting", "starting", "running", "permission", "finished", "failed", "unknown", "stopped"]),
  agent: z.uuid().optional(), message: z.uuid().optional(), started: timestamp.optional(),
  report: z.string().optional(), error: z.string().optional(),
});
export const goal = z.object({
  id: z.uuid(), revision: z.number().int(), text: z.string(), workspace: id, name: z.string(), repo: z.string(),
  policy: goalRequest.shape.policy, bot: id.optional(), botName: z.string().optional(), follow: z.uuid().optional(),
  created: timestamp, updated: timestamp, at: timestamp.optional(), budget: goalRequest.shape.budget,
  intent: z.enum(intents), complexity: z.enum(complexities), ui: z.boolean(),
  status: z.enum(["scheduled", "queued", "approval", "running", "pausing", "paused", "cancelling",
    "permission", "failed", "uncertain", "completed", "cancelled", "detached"]),
  branch: z.string(), base: z.string(), directory: z.string().optional(),
  index: z.number().int().nonnegative(), stages: z.array(z.array(assignment)),
  changedFiles: z.array(z.string()).optional(), attempts: z.array(assignment).optional(),
  notes: z.array(z.string()), activity: z.array(z.string()), issue: z.string().optional(),
});
export const controls = ["detach", "approve", "pause", "resume", "cancel", "retry", "now", "note"] as const;
export const goalAction = z.strictObject({
  op: z.literal("control"), id: z.uuid(), revision: z.number().int(),
  action: z.enum(controls), note: z.string().trim().min(1).max(1600).optional(),
  budget: goalRequest.shape.budget,
});
const workspace = z.object({ id, name: z.string(), repo: z.string(), project: id });
const bot = z.object({ id, name: z.string(), description: z.string(), model: z.string(), available: z.boolean().optional(), blocked: z.string().optional() });
export const goalsRpc = defineRpc({
  name: "dispatch.goals",
  input: z.discriminatedUnion("op", [
    z.strictObject({ op: z.literal("list"), checkBots: id.optional(), page: z.number().int().min(0).optional() }),
    goalRequest.extend({ op: z.literal("create") }), goalAction,
  ]),
  output: z.object({
    goals: z.array(goal), workspaces: z.array(workspace), bots: z.array(bot),
    more: z.boolean(), error: z.string().optional(), changed: z.string().optional(),
  }),
});
export type Goal = z.output<typeof goal>;
export type Assignment = z.output<typeof assignment>;
export type GoalRequest = z.output<typeof goalRequest>;
export type GoalAction = z.output<typeof goalAction>;
export type GoalBoard = z.output<typeof goalsRpc.output>;
export type GoalInput = z.output<typeof goalsRpc.input>;
export const lanes = ["Needs attention", "Active", "Scheduled", "Completed"] as const;
export function lane(status: Goal["status"]) {
  switch (status) {
    case "scheduled": return 2;
    case "detached": case "cancelled": case "completed": return 3;
    case "running": case "queued": case "pausing": case "cancelling": return 1;
    default: return 0;
  }
}
