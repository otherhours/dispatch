import {
  agentTitle,
  attentionReason,
  waitingOnText,
  type OfficeModel,
  type OfficeRow,
} from "../shared/model.js";
import { eventText } from "./activity-feed-text.js";
import { timeText } from "./list-text.js";
import type { TaskAttentionRow } from "./task-attention.js";

export const SECTIONS = ["Squad", "Action", "In play", "Bench"] as const;
export type Section = (typeof SECTIONS)[number];
type Group = Exclude<Section, "Squad">;

export interface Player {
  /** Navigation only. Never a shirt number or accessible label. */
  id: string;
  number: number;
  name: string;
  detail: string | null;
  status: string;
  group: Group;
  priority: number;
  askedAt: number;
}

/** Keep a shirt for the lifetime of this open card, even when a desk moves or goes away. */
export function squadNumbers(model: OfficeModel, previous: ReadonlyMap<string, number>) {
  let added: Map<string, number> | undefined;
  for (const id of model.agents.keys()) {
    if (previous.has(id)) continue;
    added ??= new Map(previous);
    added.set(id, added.size + 1);
  }
  return added ?? previous;
}

export function shirt(number: number): string {
  return String(number).padStart(2, "0");
}

function activity({ agent, waitingOn, step }: OfficeRow): string {
  if (waitingOn) return waitingOnText(waitingOn);
  if (agent.status === "initializing") return "Starting";
  if (agent.status === "idle") return "Idle";
  if (!step) return "Working";
  if (step.kind === "test" && step.result)
    return step.result === "passed" ? "Tests passed" : "Tests failed";
  if (step.kind === "deploy" && step.result)
    return step.result === "passed" ? "Deploy passed" : "Deploy failed";
  return eventText(step.kind);
}

type Issue = "blocked" | "stalled";

/** The names of a lead and its direct reports are replaced by the same shirts in both modes. */
function relationships(model: OfficeModel, numbers: ReadonlyMap<string, number>) {
  const leads = new Map<string, string[]>();
  const roles = new Map<string, string>();
  for (const { id, parentAgentId } of model.agents.values()) {
    if (!parentAgentId || id === parentAgentId || !model.agents.has(parentAgentId)) continue;
    const captain = numbers.get(parentAgentId);
    const number = numbers.get(id);
    if (!captain || !number) continue;
    roles.set(id, `Supports #${shirt(captain)}`);
    const reports = leads.get(parentAgentId) ?? [];
    reports.push(`#${shirt(number)}`);
    leads.set(parentAgentId, reports);
  }
  for (const [id, reports] of leads) {
    const extra = reports.length > 2 ? ` +${reports.length - 2}` : "";
    const lead = `Leads ${reports.slice(0, 2).join(", ")}${extra}`;
    roles.set(id, [roles.get(id), lead].filter(Boolean).join(" · "));
  }
  return roles;
}

function position(
  row: OfficeRow,
  issue: Issue | undefined,
  now: number,
): Pick<Player, "priority" | "status" | "group"> {
  const { agent } = row;
  const reason = attentionReason(agent);
  const signals: string[] = [];
  if (reason === "permission") {
    signals.push(eventText("permission", { permissionKind: agent.permissions[0].kind }));
    const wait = timeText(row, now);
    if (wait) signals.push(wait);
  }
  if (issue) signals.push(issue === "blocked" ? "Task blocked" : "Task stalled");
  if (agent.status === "error") signals.push("Session error");
  if (signals.length) {
    let priority = 3;
    if (reason === "permission") priority = 0;
    else if (issue === "blocked") priority = 1;
    else if (reason === "error") priority = 2;
    return { group: "Action", priority, status: signals.join(" · ") };
  }
  const status = activity(row);
  if (agent.status === "idle" && !row.waitingOn) return { group: "Bench", priority: 6, status };
  return { group: "In play", priority: row.waitingOn ? 4 : 5, status };
}

/** A desk counts once even when several tasks, duties or requests need attention. */
export function teamSheet(
  model: OfficeModel,
  tasks: readonly TaskAttentionRow[],
  numbers: ReadonlyMap<string, number>,
  streamer: boolean,
  now: number,
) {
  const counts: Record<Section, number> = { Squad: 0, Action: 0, "In play": 0, Bench: 0 };
  const players: Player[] = [];
  if (model.replayed) return { counts, players };
  const issues = new Map<string, Issue>();
  // The Tasks card already deduplicates linked claims and knows when a duty has stalled.
  for (const { kind, post } of tasks) {
    const id = post.claimedBy;
    if (id && kind !== "merged" && issues.get(id) !== "blocked") issues.set(id, kind);
  }
  const roles = relationships(model, numbers);
  for (const room of model.rooms) {
    for (const row of room.rows) {
      const { agent } = row;
      const number = numbers.get(agent.id);
      if (number === undefined) continue;
      const role = roles.get(agent.id);
      const state = position(row, issues.get(agent.id), now);
      const asked = Date.parse(agent.permissionSince ?? "");
      players.push({
        id: agent.id,
        number,
        name: streamer ? (role ?? "Agent") : agentTitle(agent),
        detail: streamer ? null : [role, room.name, agent.provider].filter(Boolean).join(" · "),
        ...state,
        askedAt: state.priority === 0 && Number.isFinite(asked) ? asked : Infinity,
      });
      counts[state.group]++;
      counts.Squad++;
    }
  }
  players.sort((a, b) => a.priority - b.priority || a.askedAt - b.askedAt || a.number - b.number);
  return { counts, players };
}
