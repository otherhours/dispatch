import { expect, test } from "vitest";
import type { OfficeAgent, Post } from "../shared/contracts.js";
import { buildOfficeModel, type OfficeModel } from "../shared/model.js";
import { squadNumbers, teamSheet } from "./matchday.js";
import { EMPTY_OFFICE } from "./office-state.js";
import { taskAttentionRows } from "./task-attention.js";

const now = Date.parse("2026-11-17T12:00:00Z");
const earlier = "2026-11-17T11:30:00Z";
const permissions: OfficeAgent["permissions"] = [{ id: "p1", kind: "tool", title: "Private tool" }];

function agent(id: string, extra: Partial<OfficeAgent> = {}): OfficeAgent {
  return {
    id,
    title: "Private session",
    provider: "Private provider",
    model: "Private model",
    status: "idle",
    workspaceId: null,
    parentAgentId: null,
    permissions: [],
    createdAt: earlier,
    ...extra,
  };
}

function claim(seq: number, claimedBy: string, extra: Partial<Post> = {}): Post {
  return {
    id: `p${seq}`,
    seq,
    board: "lobby",
    kind: "task",
    text: "Private task",
    author: "user",
    state: "claimed",
    claimedBy,
    createdAt: earlier,
    updatedAt: earlier,
    ...extra,
  };
}

function sheet(model: OfficeModel, streamer = true) {
  return teamSheet(
    model,
    taskAttentionRows(model, now),
    squadNumbers(model, new Map()),
    streamer,
    now,
  );
}

test("requests sort oldest first ahead of blocks, errors and stalls, with one shirt per desk", () => {
  const model = buildOfficeModel({
    ...EMPTY_OFFICE,
    agents: [
      agent("bench"),
      agent("new", { permissions, permissionSince: "2026-11-17T11:59:00Z" }),
      agent("unknown", { permissions, permissionSince: "invalid" }),
      agent("error", { status: "error" }),
      agent("missing", { status: "closed" }),
      agent("stalled"),
      agent("blocked"),
      agent("first", { permissions, permissionSince: earlier }),
    ],
    boards: {
      lobby: [
        claim(1, "stalled"),
        claim(2, "blocked", { blocked: "Private reason" }),
        claim(3, "blocked"),
        claim(4, "first", { blocked: "Private reason" }),
        claim(5, "missing"),
        claim(6, "bench", { state: "done", blocked: "stale" }),
      ],
    },
  });
  const { counts, players } = sheet(model);
  expect(counts).toEqual({ Squad: 7, Action: 6, "In play": 0, Bench: 1 });
  expect(players.map((player) => player.id)).toEqual([
    "first",
    "new",
    "unknown",
    "blocked",
    "error",
    "stalled",
    "bench",
  ]);
  expect(players.map((player) => player.status)).toEqual([
    "Needs permission · Waiting 30m · Task blocked",
    "Needs permission · Waiting 1m",
    "Needs permission",
    "Task blocked",
    "Session error",
    "Task stalled",
    "Idle",
  ]);
  expect(JSON.stringify(players)).not.toContain("Private");
});

test("a working sub-agent across rooms keeps its lead in play without requesting action", () => {
  const model = buildOfficeModel({
    ...EMPTY_OFFICE,
    agents: [
      agent("parent"),
      agent("child", { status: "running", parentAgentId: "parent", workspaceId: "w" }),
    ],
    workspaces: [{ id: "w", name: "Private workspace", projectName: "Private project" }],
    activity: { child: "Private activity" },
    doing: { child: { key: "Private key", kind: "test", result: "failed", label: "Private file" } },
  });
  const { players, counts } = sheet(model);
  expect(counts).toEqual({ Squad: 2, Action: 0, "In play": 2, Bench: 0 });
  expect(players[0]).toMatchObject({ name: "Leads #02", status: "Waiting on 1 sub-agent" });
  expect(players[1]).toMatchObject({ name: "Supports #01", status: "Tests failed" });
  expect(JSON.stringify(players)).not.toContain("Private");
  expect(sheet(model, false).players[1]).toMatchObject({
    name: "Private session",
    detail: "Supports #01 · Private workspace · Private provider",
    status: "Tests failed",
  });
  expect(sheet({ ...model, replayed: true }).players).toHaveLength(0);
});

test("the lineup traces nested support and omits missing, self and closed links", () => {
  const model = buildOfficeModel({
    ...EMPTY_OFFICE,
    agents: [
      agent("lead", { parentAgentId: "lead" }),
      agent("mid", { parentAgentId: "lead" }),
      agent("child", { parentAgentId: "mid" }),
      agent("extra", { parentAgentId: "lead" }),
      agent("another", { parentAgentId: "lead" }),
      agent("orphan", { parentAgentId: "gone" }),
      agent("gone", { parentAgentId: "lead", status: "closed" }),
    ],
  });
  expect(sheet(model).players.map(({ name }) => name)).toEqual([
    "Leads #02, #04 +1",
    "Supports #01 · Leads #03",
    "Supports #02",
    "Supports #01",
    "Supports #01",
    "Agent",
  ]);
});

test("a new starter cannot inherit a departed agent's shirt while the card is open", () => {
  const first = buildOfficeModel({ ...EMPTY_OFFICE, agents: [agent("left"), agent("kept")] });
  const later = buildOfficeModel({
    ...EMPTY_OFFICE,
    agents: [agent("new", { status: "initializing" }), agent("kept", { status: "running" })],
    activity: { kept: "Private command" },
  });
  const prior = squadNumbers(first, new Map());
  const next = squadNumbers(later, prior);
  expect(prior.has("new")).toBe(false);
  expect(squadNumbers(later, next)).toBe(next);
  expect(
    teamSheet(later, [], next, true, now).players.map(({ number, status }) => [number, status]),
  ).toEqual([
    [2, "Working"],
    [3, "Starting"],
  ]);
});
