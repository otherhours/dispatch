import { useRpc, type PluginScreenProps } from "@getpaseo/plugin/client";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import {
  goalsRpc, lane, lanes, policyNames, type Goal, type GoalAction, type GoalBoard, type GoalInput, type Assignment,
} from "../shared/goals";
import { budgetAgeMs } from "../shared/orchestrator/budget";
import { suggestTask, taskLengthLimit } from "../shared/orchestrator/task-intent";

type Colors = PluginScreenProps["theme"]["colors"];
type Submission = Extract<GoalInput, { op: "create" }>;
type Props = PluginScreenProps & { assistants?: () => void };
const row = { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" } as const;
const labels = {
  detach: "Stop tracking", approve: "Approve stage", pause: "Pause after stage", resume: "Resume",
  now: "Run now", retry: "Retry", cancel: "Cancel goal", note: "Add instructions",
};
const states: Record<Goal["status"], string> = {
  approval: "Approval needed", permission: "Open agent for permission", queued: "Preparing",
  running: "In progress", pausing: "Finishing this stage", paused: "Paused", scheduled: "Scheduled",
  failed: "Needs review", uncertain: "Checking previous run", cancelling: "Stopping workers",
  detached: "Tracking stopped", completed: "Completed", cancelled: "Cancelled",
};
const muted = (c: Colors) => ({ color: c.foregroundMuted, fontSize: 13, lineHeight: 19 });
const heading = (c: Colors) => ({ color: c.foreground, fontWeight: "600", fontSize: 16 } as const);

type Choice = { c: Colors; title: string; onPress(): void; selected?: boolean; disabled?: boolean; primary?: boolean };
function Button({ c, title, onPress, selected, disabled, primary }: Choice) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ selected, disabled }}
    disabled={disabled} onPress={onPress} style={({ pressed }) => ({
      minHeight: 40, maxWidth: "100%", justifyContent: "center", alignItems: "center",
      paddingHorizontal: 12, paddingVertical: 9, borderRadius: 9, borderWidth: 1,
      borderColor: selected || primary ? c.accent : c.border,
      backgroundColor: primary ? c.accent : selected ? c.surface2 : c.surface1,
      opacity: disabled || pressed ? 0.55 : 1,
    })}>
    <Text style={{ color: primary ? c.accentForeground : c.foreground, fontWeight: "600", fontSize: 13 }}>{title}</Text>
  </Pressable>;
}

type Field = { c: Colors; label: string; value: string; change(value: string): void; placeholder?: string; multiline?: boolean };
function Input({ c, label, value, change, placeholder, multiline }: Field) {
  return <TextInput accessibilityLabel={label} value={value} onChangeText={change} placeholder={placeholder}
    placeholderTextColor={c.foregroundMuted} multiline={multiline} style={{
      color: c.foreground, backgroundColor: c.surface1, borderWidth: multiline ? 0 : 1, borderColor: c.border,
      borderRadius: 9, padding: multiline ? 5 : 11, minHeight: multiline ? 85 : 44,
      textAlignVertical: "top", fontSize: multiline ? 17 : 15,
    }} />;
}

function localTime(text: string) {
  const parts = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)$/.exec(text.trim());
  if (!parts) return NaN;
  const [, year, month, day, hour, minute] = parts.map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day ||
      date.getHours() !== hour || date.getMinutes() !== minute) return NaN;
  return date.getTime();
}
const validBudget = (text: string) => !text || /^(100|[1-9]?[0-9])$/.test(text);
const newKey = () => "goal_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);

function useBoard(page: number) {
  const rpc = useRpc(goalsRpc);
  const latest = useRef(rpc);
  latest.current = rpc;
  const [board, setBoard] = useState<GoalBoard>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const serial = useRef(0), submitting = useRef(false);
  useEffect(() => {
    let alive = true, reading = false;
    async function load() {
      if (reading || submitting.current) return;
      reading = true;
      const n = ++serial.current;
      try {
        const data = await latest.current({ op: "list", page });
        if (alive && n === serial.current) { setBoard(data); setOffline(false); }
      } catch { if (alive && n === serial.current) setOffline(true); }
      finally { reading = false; }
    }
    void load();
    const timer = setInterval(load, 4000);
    return () => { alive = false; clearInterval(timer); };
  }, [page]);

  async function send(request: Submission | GoalAction) {
    if (submitting.current) return;
    submitting.current = true;
    ++serial.current;
    setBusy(true);
    setError("");
    try {
      const data = await rpc(request);
      setBoard(data);
      setOffline(false);
      if (data.error) setError(data.error);
      return data;
    } catch {
      setError(request.op === "create" ? "Connection interrupted. Retry the same request to avoid creating a duplicate."
        : "Could not confirm the action. Review the refreshed goal before trying again.");
      return null;
    } finally { submitting.current = false; setBusy(false); }
  }
  return { board, busy, error, offline, send };
}

type Board = ReturnType<typeof useBoard>;
function Composer({ c, board, busy, send, assistants, follow, done }: Board & {
  c: Colors; assistants?: () => void; follow?: Goal; done(id?: string): void;
}) {
  const [text, setText] = useState(""), [workspace, setWorkspace] = useState(follow?.workspace ?? "");
  const [bot, setBot] = useState(follow?.bot ?? "");
  const [policy, setPolicy] = useState<Goal["policy"]>("edits"), [budget, setBudget] = useState("");
  const [when, setWhen] = useState("");
  const [panel, setPanel] = useState("");
  const [pending, setPending] = useState<Submission>();
  const [filter, setFilter] = useState("");
  const sources = board?.workspaces ?? [], bots = board?.bots ?? [];
  const [readAt, setReadAt] = useState(0);
  const expired = !!budget && budget !== "0" && Date.now() - readAt >= budgetAgeMs;
  const current = sources.find(w => w.id === workspace) ?? (!workspace && sources.length === 1 ? sources[0] : undefined);
  const [checked, setChecked] = useState<GoalBoard["bots"]>();
  const lookup = useRpc(goalsRpc);
  const lookupRef = useRef(lookup);
  lookupRef.current = lookup;
  useEffect(() => {
    if (panel !== "bot" || !current || !bots.length) return;
    let active = true;
    setChecked(undefined);
    void lookupRef.current({ op: "list", checkBots: current.id }).then(result => {
      if (active) setChecked(result.bots);
    }).catch(() => { if (active) setChecked([]); });
    return () => { active = false; };
  }, [panel, current?.id, bots.length]);
  const specialist = bots.find(b => b.id === bot);
  const date = when ? localTime(when) : undefined;
  const valid = !when || (Number.isFinite(date) && date! > Date.now());
  const hint = suggestTask(text);
  const toggle = (id: string) => setPanel(panel === id ? "" : id);
  async function submit() {
    if (!current && !pending) return;
    if (!pending && budget && budget !== "0" && Date.now() - readAt >= budgetAgeMs) {
      setPanel("options");
      return;
    }
    const request = pending ?? {
      op: "create" as const, key: newKey(), workspace: current!.id, text: text.trim(), policy,
      ...(bot ? { bot } : {}), ...(budget ? { budget: Number(budget) } : {}),
      ...(date ? { at: date } : {}), ...(follow ? { follow: follow.id } : {}),
    };
    const data = await send(request);
    if (data === null) { setPending(request); return; }
    if (!data) return;
    setPending(undefined);
    if (!data.error) {
      setText(""); setWhen(""); setPanel(""); setBot(""); setBudget(""); setPolicy("edits");
      setWorkspace(request.workspace); done(data.changed);
    }
  }
  return <View style={{ gap: 10 }}>
    <View style={{ backgroundColor: c.surface1, borderColor: c.border, borderWidth: 1, borderRadius: 15, padding: 14, gap: 10 }}>
      {follow && <View style={row}><Text style={muted(c)}>Continue in {follow.branch}</Text>
        <Button c={c} title="Remove follow-up" disabled={!!pending} onPress={() => done()} /></View>}
      {pending ? <>
        <Text style={heading(c)}>{pending.text}</Text>
        <View style={row}>
          <Button c={c} primary title="Retry submission" disabled={busy} onPress={() => void submit()} />
          <Button c={c} title="Discard submission" disabled={busy} onPress={() => setPending(undefined)} />
        </View>
      </> : <>
        <Input c={c} label="Goal" value={text} change={setText} multiline placeholder="Describe a change, ask a question, or plan a review…" />
        <View style={row}>
          <Button c={c} title={current ? current.repo + " · " + current.name : "Choose workspace"} disabled={!!follow}
            selected={panel === "workspace"} onPress={() => toggle("workspace")} />
          <Button c={c} title={specialist?.name || "Auto-assign"} selected={panel === "bot"} onPress={() => toggle("bot")} />
          <Button c={c} title={when ? "Scheduled" : "Schedule"} selected={panel === "schedule"} onPress={() => toggle("schedule")} />
          <Button c={c} title={policy !== "edits" ? policyNames[policy] : "Options"} selected={panel === "options"} onPress={() => toggle("options")} />
          <View style={{ flexGrow: 1, minWidth: 0 }} />
          <Button c={c} primary title={when ? "Schedule goal" : "Dispatch"} disabled={busy || !current || !text.trim() ||
            text.length > taskLengthLimit || !validBudget(budget) || expired || !valid || (!!bot && (!specialist || !!specialist.blocked))}
            onPress={() => void submit()} />
        </View>
        {panel === "workspace" && <>
          <Text style={heading(c)}>Repository and workspace</Text>
          {sources.length > 6 && <Input c={c} label="Find a workspace" placeholder="Filter by name" value={filter} change={setFilter} />}
          <View style={row}>{sources.filter(w => (w.repo + " " + w.name).toLowerCase().includes(filter.toLowerCase())).map(w =>
            <Button key={w.id} c={c} title={w.repo + " · " + w.name} selected={current?.id === w.id}
              onPress={() => { setWorkspace(w.id); setPanel(""); setFilter(""); }} />)}</View>
        </>}
        {panel === "bot" && <>
          <Text style={heading(c)}>Choose a Bot</Text>
          <Text style={muted(c)}>Auto-assign builds a team. Choose one specialist to use its role and model for the whole goal.</Text>
          <View style={row}>
            <Button c={c} title="Auto-assign team" selected={!bot} onPress={() => { setBot(""); setPanel(""); }} />
            {assistants && <Button c={c} title="Chat with Assistants" onPress={assistants} />}
          </View>
          {!bots.length && <Text style={muted(c)}>{assistants ? "Create a Bot in Assistants." : "Enable Assistants in Settings to add Bots."}</Text>}
          {bots.map(saved => {
            const b = checked?.find(item => item.id === saved.id && item.model === saved.model) ?? saved;
            return <View key={b.id} style={{ gap: 5 }}>
            <View style={row}><Button c={c} title={b.name} disabled={!!b.blocked} selected={bot === b.id}
              onPress={() => { setBot(b.id); setPanel(""); }} />
              <Text style={muted(c)}>{b.model} · {b.blocked ?? (b.available ? "Available" : current && !checked ? "Checking…" : "Checked at launch")}</Text></View>
            <Text style={muted(c)}>{b.description}</Text>
          </View>; })}
        </>}
        {panel === "options" && <>
          <Text style={heading(c)}>Ask for approval</Text>
          <View style={row}>{(Object.keys(policyNames) as Goal["policy"][]).map(p =>
            <Button key={p} c={c} title={policyNames[p]} selected={policy === p} onPress={() => setPolicy(p)} />)}</View>
          <Text style={muted(c)}>Within permissions starts each stage automatically. Paseo permission requests still require your response.</Text>
          <Text style={heading(c)}>Remaining Codex allowance</Text>
          <Input c={c} label="Budget percentage" value={budget} change={value => { setBudget(value); setReadAt(Date.now()); }} placeholder="Unknown · optional" />
          <Text style={muted(c)}>Enter a percentage from 0 to 100. Zero blocks launch. Other readings expire in 15 minutes.</Text>
        </>}
        {panel === "schedule" && <>
          <Text style={heading(c)}>Schedule once · local time</Text>
          <Input c={c} label="Local date and time" value={when} change={setWhen} placeholder="YYYY-MM-DD HH:mm" />
          <View style={row}>
            {[15, 60, 1440].map((mins, i) => <Button key={mins} c={c} title={["In 15 min", "In 1 hour", "In 24 hours"][i]} onPress={() => {
              const d = new Date(Date.now() + mins * 60000);
              setWhen(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace("T", " "));
            }} />)}
            <Button c={c} title="Run now" onPress={() => { setWhen(""); setPanel(""); }} />
          </View>
        </>}
        {!!when && <Text style={muted(c)}>{valid ? "Starts " + new Date(date!).toLocaleString() : "Enter a valid future local date and time."}</Text>}
        {expired && <Text style={muted(c)}>Budget reading expired. Refresh it in Options.</Text>}
        {!validBudget(budget) && <Text style={muted(c)}>Enter a whole percentage between 0 and 100.</Text>}
        {text.length > taskLengthLimit && <Text style={muted(c)}>Shorten the goal to {taskLengthLimit} characters.</Text>}
        {!!text.trim() && !hint && <Text style={muted(c)}>Unclear request. Dispatch will investigate without edits. Start with “Fix” or “Build” to request changes.</Text>}
      </>}
    </View>
    <Text style={muted(c)}>{board && !sources.length ? "Open a Git workspace on this host to get started."
      : follow ? "Uses the original goal’s worktree, including pending edits."
      : "New worktree from committed HEAD · Codex only · " + policyNames[policy]}</Text>
  </View>;
}

function team(g: Goal) {
  return g.stages[Math.min(g.index, g.stages.length - 1)] ?? [];
}
function previewText(text: string) {
  return text.replace(/^DONE:\s*/i, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/`/g, "");
}
function update(g: Goal) {
  if (g.issue) return g.issue;
  if (g.status === "scheduled") return (g.botName ?? "Auto-assign") + " · " + new Date(g.at!).toLocaleString();
  const workers = team(g);
  const problem = workers.find(a => a.error);
  if (problem) return problem.error;
  if (g.status === "approval") return workers.map(a => a.name).join(" + ") + (workers.some(a => a.write) ? " · Approve changes in the goal worktree" : " · Review the proposed stage");
  if (g.status === "completed") return workers.map(a => previewText(a.report ?? "").split("\n", 1)[0]).join(" · ");
  if (g.status === "running") return workers.map(a => a.name + " · " + a.state).join("   ");
  if (g.status === "cancelled") return "Stopped " + new Date(g.updated).toLocaleString();
  return g.activity.at(-1);
}

// Preserve attribution and keep unstructured responses visible. An omitted check
// means the worker did not report it, never that the check passed.
function Outcome({ g, c }: { g: Goal; c: Colors }) {
  const groups = ["Outcome", "Verification", "Open issues", "Next steps"];
  const sections = groups.map(() => [] as string[]);
  for (const a of g.stages.slice(0, g.index).flat().filter(a => a.write || team(g).includes(a))) {
    const parts = (a.report ?? "").replace(/^DONE:\s*/i, "").split(/^(Verification|Open issues|Next steps):[ \t]*/im);
    if (parts[0].trim()) sections[0].push(a.name + " · " + parts[0].trim());
    for (let i = 1; i < parts.length; i += 2) {
      const section = groups.findIndex(x => x.toLowerCase() === parts[i].toLowerCase());
      if (section >= 0 && parts[i + 1].trim()) sections[section].push(a.name + " · " + parts[i + 1].trim());
    }
  }
  return <View style={{ gap: 10 }}>
    {groups.map((name, i) => sections[i].length ? <View key={name} style={{ gap: 5 }}>
      <Text style={heading(c)}>{name}</Text>
      {sections[i].map((entry, j) => <Text key={j} selectable style={{ color: c.foreground, lineHeight: 21 }}>{previewText(entry)}</Text>)}
    </View> : null)}
  </View>;
}

function Detail({ c, g, busy, send, open, follow }: Pick<Board, "busy" | "send"> & {
  c: Colors; g: Goal; open?(id: string): void; follow(): void;
}) {
  const [note, setNote] = useState(""), [amount, setAmount] = useState("");
  const [details, setDetails] = useState(false);
  const [confirm, setConfirm] = useState<"cancel" | "detach">();
  const ended = lane(g.status) === 3;
  const canDetach = g.status === "uncertain" && team(g).every(a => !["running", "starting", "permission"].includes(a.state));
  const controls: GoalAction["action"][] = [];
  if (g.status === "approval") controls.push("approve");
  if (["running", "queued", "permission"].includes(g.status)) controls.push("pause");
  if (g.status === "paused") controls.push("resume");
  if (g.status === "scheduled") controls.push("now");
  if (g.status === "failed") controls.push("retry");
  async function act(action: GoalAction["action"]) {
    const response = await send({ op: "control", id: g.id, revision: g.revision, action,
      ...(action === "note" ? { note: note.trim() } : {}),
      ...(action === "retry" && amount ? { budget: Number(amount) } : {}) });
    if (response && !response.error) { if (action === "note") setNote(""); setConfirm(undefined); }
  }
  function agent(a: Assignment, key: number) {
    return <View key={key} style={{ backgroundColor: c.surface2, padding: 12, borderRadius: 10, gap: 6 }}>
      <View style={row}>
        <Text style={heading(c)}>{a.name}</Text>
        <Text style={muted(c)}>{a.state} · {a.write ? "Can edit" : "Read-only"}</Text>
      </View>
      <Text style={muted(c)}>{a.task}</Text>
      {details && <Text style={muted(c)}>{a.provider} · {a.reason}</Text>}
      {!!a.error && <Text style={{ ...muted(c), color: c.statusWarning }}>{a.error}</Text>}
      {!!a.report && <Text selectable style={{ color: c.foreground, lineHeight: 21 }}>{a.report}</Text>}
      {!!a.agent && !!open && <View style={row}><Button c={c} title={"Open " + a.name + " agent"} onPress={() => open(a.agent!)} /></View>}
    </View>;
  }
  return <View style={{ gap: 12 }}>
    {!!g.issue && <Text style={{ ...muted(c), color: c.statusWarning }}>{g.issue}</Text>}
    {g.status === "approval" && <Text style={muted(c)}>{g.intent} · {g.complexity} · {policyNames[g.policy]}</Text>}
    {g.status === "approval" && team(g).filter(a => a.state === "waiting").map((a, i) =>
      <Text key={i} style={muted(c)}>{a.name} · {a.provider} · {a.write ? "Can edit" : "Read-only"}</Text>)}
    {g.status === "failed" && g.budget === 0 &&
      <Input c={c} label="Updated budget" value={amount} change={setAmount} placeholder="Remaining Codex percentage" />}
    {g.status === "pausing" && <Text style={muted(c)}>Active workers will finish. No new stage will start.</Text>}
    {canDetach && <Text style={{ ...muted(c), color: c.statusWarning }}>
      Paseo cannot confirm the worker. Stopping tracking leaves its session untouched and blocks new goals in this worktree.
    </Text>}
    <View style={row}>
      {controls.map(action => <Button key={action} c={c} primary title={labels[action]}
        disabled={busy || (action === "retry" && g.budget === 0 && !(validBudget(amount) && Number(amount) > 0))}
        onPress={() => void act(action)} />)}
      {ended && g.status !== "detached" && !!g.directory && <Button c={c} title="Follow up" onPress={follow} />}
      <Button c={c} title={details ? "Hide details" : "Assignment & activity"} onPress={() => setDetails(!details)} />
      {canDetach && <Button c={c} title={confirm === "detach" ? "Confirm stop tracking" : labels.detach}
        disabled={busy} onPress={() => confirm === "detach" ? void act("detach") : setConfirm("detach")} />}
      {!canDetach && !ended && g.status !== "cancelling" && <Button c={c} title={confirm === "cancel" ? "Confirm cancellation" : labels.cancel}
        disabled={busy} onPress={() => confirm === "cancel" ? void act("cancel") : setConfirm("cancel")} />}
      {confirm && !ended && <Button c={c} title="Keep goal" onPress={() => setConfirm(undefined)} />}
    </View>
    {details && <View style={{ gap: 5 }}>
      <Text style={muted(c)}>{g.intent} · {g.complexity} · {policyNames[g.policy]}{g.budget !== undefined ? " · " + g.budget + "% at entry" : ""}</Text>
      <Text selectable style={muted(c)}>{g.branch} · {g.base.slice(0, 10)}{g.directory ? "\n" + g.directory : ""}</Text>
      {g.activity.map((line, i) => <Text key={i} style={muted(c)}>{line}</Text>)}
      {!!g.attempts?.length && <><Text style={heading(c)}>Previous attempts</Text>{g.attempts.map(agent)}</>}
    </View>}
    {g.status === "completed" && <Outcome g={g} c={c} />}
    {!!g.changedFiles?.length && <View style={{ gap: 4 }}>
      <Text style={heading(c)}>Worktree changes{g.changedFiles.length === 100 ? " · first 100" : ""}</Text>
      <Text selectable style={muted(c)}>{g.changedFiles.join("\n")}</Text>
    </View>}
    {g.notes.map((n, i) => <Text key={i} style={muted(c)}>You · {n}</Text>)}
    {!ended && g.status !== "cancelling" && g.notes.length < 12 && <View style={{ gap: 6 }}>
      <Input c={c} label="Additional instructions" value={note} change={setNote} placeholder="Instructions for the next stage…" />
      {!!note && <Button c={c} title="Add instructions" disabled={busy || !note.trim() || note.length > 1600} onPress={() => void act("note")} />}
    </View>}
    {(!ended || details) && g.stages.map((stage, i) => <View key={i} style={{ gap: 6 }}>
      <Text style={heading(c)}>Stage {i + 1} · {i < g.index ? "Finished" : ended ? "Stopped" : i === g.index ? "Current" : "Waiting"}</Text>
      {stage.map(agent)}
    </View>)}
  </View>;
}

export function Goals({ theme, host, layout, navigation, assistants }: Props) {
  const c = theme.colors;
  const [page, setPage] = useState(0), [filter, setFilter] = useState(-1);
  const [expanded, setExpanded] = useState<string>(), [follow, setFollow] = useState<Goal>();
  const scroll = useRef<ScrollView>(null);
  const state = useBoard(page);
  const { board, error, offline } = state;
  const groups = lanes.map((_, index) => board?.goals.filter(g => lane(g.status) === index) ?? []);
  return <ScrollView ref={scroll} style={{ flex: 1, backgroundColor: c.surface0 }} keyboardShouldPersistTaps="handled"
    contentContainerStyle={{ alignItems: "center", padding: layout.compact ? 14 : 28, paddingBottom: 60 }}>
    <View style={{ width: "100%", maxWidth: 910, gap: 18 }}>
      <Text accessibilityRole="header" style={{ ...heading(c), fontSize: layout.compact ? 26 : 33, letterSpacing: -1 }}>
        What would you like to accomplish?
      </Text>
      <Composer key={follow?.id ?? "new"} c={c} {...state} assistants={assistants} follow={follow} done={id => {
        setFollow(undefined); setExpanded(id); setFilter(-1); setPage(0);
      }} />
      {(offline || !!error) && <Text accessibilityLiveRegion="polite" style={{ ...muted(c), color: c.statusWarning }}>
        {offline ? "Unable to refresh goals. Reconnecting…" : error}
      </Text>}
      {!board && <Text style={muted(c)}>Loading goals…</Text>}
      {board && <View style={{ ...row, gap: 14, borderBottomWidth: 1, borderColor: c.border }}>
        {["All goals", ...lanes].map((name, i) => <Pressable key={name} accessibilityRole="button" accessibilityLabel={name}
          accessibilityState={{ selected: filter === i - 1 }} onPress={() => setFilter(i - 1)}
          style={{ paddingVertical: 10, borderBottomWidth: 2, borderColor: filter === i - 1 ? c.accent : "transparent" }}>
          <Text style={{ ...muted(c), color: filter === i - 1 ? c.foreground : c.foregroundMuted, fontWeight: "600" }}>
            {name}  {i ? groups[i - 1].length : board.goals.length}{board.more && (!i || i === 4) ? "+" : ""}
          </Text>
        </Pressable>)}
      </View>}
      {board && (filter < 0 ? !board.goals.length : !groups[filter].length) &&
        <Text style={muted(c)}>{filter < 0 ? "Your first goal will appear here." : "No goals in this group."}</Text>}
      {board && groups.map((items, i) => {
        if ((filter !== -1 && filter !== i) || !items.length) return null;
        const color = [c.statusWarning, c.statusSuccess, c.foregroundMuted, c.foregroundMuted][i];
        return <View key={i} style={{ gap: 9 }}>
          <View style={row}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
            <Text accessibilityRole="header" style={{ ...heading(c), fontSize: 14 }}>{lanes[i]}</Text></View>
          <View style={{ backgroundColor: c.surface1, borderColor: c.border, borderWidth: 1, borderRadius: 13 }}>
            {items.map((g, j) => {
              const shown = expanded === g.id;
              return <View key={g.id} style={{ gap: 12, padding: 16, borderTopWidth: j ? 1 : 0, borderColor: c.border }}>
                <Pressable accessibilityRole="button" accessibilityLabel={(shown ? "Collapse " : "Expand ") + g.text}
                  accessibilityState={{ expanded: shown }} onPress={() => setExpanded(shown ? undefined : g.id)}
                  style={{ flexDirection: layout.compact ? "column" : "row", gap: 12 }}>
                  <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 4 }}>
                    <Text numberOfLines={shown ? undefined : 2} style={heading(c)}>{g.text}</Text>
                    <Text style={muted(c)} numberOfLines={2}>{g.repo} · {g.name} · {update(g)}</Text>
                  </View>
                  <View style={{ minWidth: 145, gap: 5 }}>
                    <Text style={{ ...muted(c), color, fontWeight: "600" }}>{states[g.status]} {shown ? "⌃" : "›"}</Text>
                    {!!g.stages.length && lane(g.status) !== 3 &&
                      <Text style={muted(c)}>Stage {Math.min(g.index + 1, g.stages.length)} of {g.stages.length}</Text>}
                  </View>
                </Pressable>
                {shown && <Detail c={c} g={g} busy={state.busy} send={state.send}
                  open={navigation ? agentId => navigation.openAgent({ agentId, serverId: host.id }) : undefined}
                  follow={() => { setFollow(g); scroll.current?.scrollTo({ y: 0, animated: true }); }} />}
              </View>;
            })}
          </View>
        </View>;
      })}
      {board && (board.more || page > 0) && (filter === -1 || filter === 3) && <View style={row}>
        <Button c={c} title="Newer" disabled={!page} onPress={() => setPage(page - 1)} />
        <Text style={muted(c)}>History · {page + 1}</Text>
        <Button c={c} title="Older" disabled={!board.more} onPress={() => setPage(page + 1)} />
      </View>}
    </View>
  </ScrollView>;
}
