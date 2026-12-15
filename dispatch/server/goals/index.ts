import { setInterval, clearInterval } from "node:timers";
import { evidenceExportSchema } from "../../shared/orchestrator/preview.ts";
import { join } from "node:path";
import { createPaseoApi, type PaseoApi } from "@getpaseo/client";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { goal, goalsRpc, lane, type GoalBoard, type GoalInput } from "../../shared/goals.ts";
import type { Modules } from "../../shared/modules.ts";
import { exportEvidence } from "../../shared/usage/form.ts";
import { discover } from "../orchestrator/preview.ts";
import { createFormStore } from "../usage/form-store.ts";
import { createStore, type Assistant } from "../bots/store.ts";
import { localDaemon } from "../bots/schedules.ts";
import { createSerialQueue } from "../bots/serial-queue.ts";
import { readJson, writeJson } from "../bots/json-file.ts";
import { changes, describe, ensureTree, snapshot, sources } from "./worktree.ts";
import { fingerprint, instruction, assignments, describeBot, GoalError } from "./plan.ts";
import { control, needsApproval, reconcile, record, start, type RecordState } from "./state.ts";
import { claim, launch, observe, pending, type Connection } from "./worker.ts";

export function engine(home: string, flags: Pick<Modules, "bots" | "usage">, signal: AbortSignal) {
  const data = join(home, "plugin-data");
  const file = join(data, "otherhours-dispatch", "goals-v1.json");
  const assistants = flags.bots ? createStore(join(data, "personal-assistants"), false) : null;
  const ratings = flags.usage ? createFormStore(join(data, "agent-usage-plugin")) : null;
  const serialize = createSerialQueue();
  const read = async () => record.array().parse(await readJson(file, []));
  const outcomes = new Map<string, { turn: string; kind: string }>();
  async function save(rows: RecordState[], g: RecordState) {
    signal.throwIfAborted();
    g.revision++;
    g.updated = Date.now();
    await writeJson(file, record.array().parse(rows), { flush: true, signal });
  }

  async function board(paseo: PaseoApi, input: GoalInput): Promise<GoalBoard> {
    const [available, bots] = await Promise.all([sources(paseo), assistants?.list() ?? []]);
    const check = input.op === "list" && input.checkBots && bots.length ?
      available.find(w => w.id === input.checkBots) : undefined;
    const discovery = check ? await discover({ paseo, agent: { cwd: check.workspaceDirectory! }, signal }, () => ["codex"]) : null;
    const profiles = discovery?.profiles ?? (bots.length ? (await paseo.config.get()).config.agentProfiles ?? [] : []);
    let changed: string | undefined;
    let error: string | undefined;
    if (input.op !== "list") {
      try {
        changed = await serialize(async () => {
          const rows = await read();
          if (input.op === "control") {
            const g = rows.find(r => r.id === input.id);
            if (!g) throw new GoalError("Goal not found.");
            control(g, input);
            await save(rows, g);
            return g.id;
          }
          const duplicate = rows.find(g => g.key === input.key);
          if (duplicate) return duplicate.id;
          const source = available.find(w => w.id === input.workspace);
          if (!source) throw new GoalError("Select a current Git workspace.");
          if (input.at !== undefined && input.at <= Date.now()) throw new GoalError("Select a time in the future.");
          const bot = bots.find(b => b.id === input.bot);
          if (input.bot && !bot) throw new GoalError("Bot unavailable.");
          const previous = rows.find(g => g.id === input.follow);
          if (input.follow && (!previous || !previous.directory || previous.workspace !== input.workspace ||
              rows.some(r => r.branch === previous.branch && (lane(r.status) !== 3 || r.status === "detached")))) {
            throw new GoalError("Follow-up requires a finished goal with an available worktree in this workspace.");
          }
          const base = previous ?? await snapshot(source).catch(() => { throw new GoalError("Cannot resolve this workspace’s committed revision."); });
          const { name, repo } = describe(source);
          const g = start(input, { name, repo, base: base.base, source: base.source }, bot?.name, previous);
          if (bot) g.botDigest = fingerprint(bot, profiles);
          if (previous) g.activity.push("Continues " + previous.id + " in its original worktree");
          rows.unshift(g);
          await save(rows, g);
          return g.id;
        });
      } catch (e) {
        if (!(e instanceof GoalError)) throw e;
        error = e.message;
      }
    }
    const rows = await read();
    const page = input.op === "list" ? input.page ?? 0 : 0;
    const history = rows.filter(g => lane(g.status) === 3).sort((a, b) => b.updated - a.updated);
    const visible = rows.filter(g => lane(g.status) !== 3).concat(history.slice(page * 10, page * 10 + 10));
    return { goals: visible.map(g => goal.parse(g)), workspaces: available.map(describe),
      bots: bots.map(b => describeBot(b, profiles, discovery?.catalog)), more: history.length > (page + 1) * 10, changed, error };
  }

  async function prepare(paseo: PaseoApi, g: RecordState, rows: RecordState[]) {
    const source = (await sources(paseo)).find(w => w.id === g.workspace);
    if (!source || (await snapshot(source)).source !== g.source) throw new GoalError("Original Git workspace is unavailable.");
    const original = rows.find(r => r.branch === g.branch && !r.follow);
    if (!original) throw new GoalError("Original goal missing.");
    if (g.budget === 0) throw new GoalError("No Codex budget left. Update the available percentage before retrying.");
    let bot: Assistant | undefined;
    if (g.bot) {
      bot = (await assistants?.list())?.find(b => b.id === g.bot);
      if (!bot) throw new GoalError("The chosen Bot is unavailable. Check Assistants settings.");
    }
    g.directory = await ensureTree(join(home, "dispatch-worktrees"), { ...g, id: original.id });
    const form = await ratings?.get();
    const plan = await assignments(paseo, g, bot, form ? evidenceExportSchema.parse(exportEvidence(form.ratings, form.now)).evidence : [], signal);
    const next = plan[g.index - g.offset];
    const old = g.stages[g.index];
    if (!next) throw new GoalError("No eligible next stage.");
    if (old) {
      for (const [i, a] of old.entries()) if (a.state === "finished") next[i] = a;
    }
    g.stages.splice(g.index, g.stages.length, ...plan.slice(g.index - g.offset));
    if (needsApproval(g)) { g.status = "approval"; return; }
    const workspace = g.target ? paseo.workspaces.ref(g.target) : await paseo.workspaces.open(g.directory);
    const state = await workspace.refresh();
    if (state?.workspaceDirectory !== g.directory || state.archivingAt) throw new GoalError("Check the isolated Paseo workspace.");
    if (!g.target) await workspace.setMetadata({ dispatchGoal: original.id });
    g.target = workspace.id;
    const workers = next.filter(a => a.state === "waiting");
    for (const a of workers) {
      claim(a);
      g.requests[a.agent!] = instruction(g, a, bot?.role, rows.find(r => r.id === g.follow));
    }
    g.sentNotes = g.notes.length;
    g.status = "running";
    g.activity.push("Starting " + workers.map(a => a.name).join(" + "));
    await save(rows, g);
    signal.throwIfAborted();
    await Promise.all(workers.map(a => launch(paseo, workspace.id, g, a, g.requests[a.agent!])));
    for (const a of workers) if (a.state !== "starting") delete g.requests[a.agent!];
    reconcile(g);
  }

  const due = (g: RecordState) => (g.status === "scheduled" && g.at! <= Date.now()) ||
    ["queued", "running", "pausing", "permission", "cancelling", "uncertain"].includes(g.status);
  async function step(conn: Connection, id: string) {
    await serialize(async () => {
      const rows = await read();
      const g = rows.find(g => g.id === id);
      if (!g || !due(g) || signal.aborted) return;
      const before = JSON.stringify(g);
      const active = g.stages[g.index]?.filter(pending) ?? [];
      if (active.length) {
        await Promise.all(active.map(async a => {
          try {
            // A crash can occur after saving a launch claim but before delivering it.
            // Recover only that immutable request, with the original daemon receipt key.
            if (a.state === "starting" && g.status === "running" && g.target && g.requests[a.agent!] &&
                !(await conn.paseo.agents.ref(a.agent!).refresh())?.agent) {
              // Do not launch a previously claimed Bot after its module or profile was withdrawn.
              if (g.bot) {
                const bot = (await assistants?.list())?.find(b => b.id === g.bot);
                const profiles = (await conn.paseo.config.get()).config.agentProfiles ?? [];
                if (!bot || fingerprint(bot, profiles) !== g.botDigest) throw new Error("Bot unavailable");
              }
              const original = rows.find(r => r.branch === g.branch && !r.follow);
              if (!original) throw new Error("Original goal missing");
              await ensureTree(join(home, "dispatch-worktrees"), { ...g, id: original.id });
              const workspace = await conn.paseo.workspaces.ref(g.target).refresh();
              if (workspace?.workspaceDirectory !== g.directory || workspace?.archivingAt) throw new Error("Workspace changed");
              signal.throwIfAborted();
              await launch(conn.paseo, g.target, g, a, g.requests[a.agent!]);
              if (a.state === "starting") {
                a.state = "unknown";
                a.error = "Paseo has not confirmed creation. Check the original agent.";
              }
              return;
            }
            await observe(conn, g, a, outcomes.get(a.agent!));
            if (!pending(a)) outcomes.delete(a.agent!);
          } catch {
            a.state = "unknown"; a.error = "Waiting to reconnect to the agent. No duplicate was started.";
          }
        }));
        reconcile(g);
      } else {
        try { await prepare(conn.paseo, g, rows); }
        catch (e) {
          signal.throwIfAborted();
          if (g.stages[g.index]?.some(pending)) throw e;
          g.status = "failed";
          g.issue = e instanceof GoalError ? e.message : "Could not prepare the isolated worktree or team. Check the workspace, Git and provider.";
        }
      }
      for (const a of active) if (a.state !== "starting") delete g.requests[a.agent!];
      if (before !== JSON.stringify(g)) {
        if (g.directory && !g.stages[g.index]?.some(pending)) {
          g.changedFiles = await changes(g).catch(() => undefined);
        }
        await save(rows, g);
      }
    });
  }
  return {
    board, step, outcomes,
    ready: async () => (await read()).filter(due).map(g => g.id),
  };
}

export default function registerGoals(server: PluginServerContext, home: string, flags: Modules) {
  const stop = new AbortController();
  const runner = engine(home, flags, stop.signal);
  const connect = localDaemon(home);
  const off = server.addHook("agent.turn.after", async ({ agent, turnId, outcome }) => {
    if (turnId && agent.metadata.dispatchGoal) runner.outcomes.set(agent.id, { turn: turnId, kind: outcome.kind });
  });
  let ticking = false;
  async function tick() {
    if (ticking || stop.signal.aborted) return;
    ticking = true;
    try {
      const ids = await runner.ready();
      if (ids.length) await connect(async client => {
        const conn = { paseo: createPaseoApi(client), cancel: (id: string) => client.cancelAgent(id) };
        for (const id of ids) {
          if (stop.signal.aborted) break;
          await runner.step(conn, id);
        }
      });
    } catch { if (!stop.signal.aborted) console.warn("Dispatch could not reconcile goal activity. Retrying."); }
    finally { ticking = false; }
  }
  server.handle(goalsRpc, async (input, { paseo }) => {
    const result = await runner.board(paseo, input);
    if (result.changed) void tick();
    return result;
  });
  const interval = setInterval(tick, 3000);

  void tick();
  return () => { stop.abort(); clearInterval(interval); off(); };
}
