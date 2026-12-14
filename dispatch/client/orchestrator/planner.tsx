import { useRpc, type PluginScreenProps } from "@getpaseo/plugin/client";
import { copyText, Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, TextInput, View, type TextStyle } from "react-native";
import {
  complexities, evidenceExportSchema, intents, previewRpc, savedRatingsRpc,
  type PreviewInput, type PreviewResult, type PreviewWorker,
} from "../../shared/orchestrator/preview";
import { suggestTask, taskLengthLimit } from "../../shared/orchestrator/task-intent";
import { useBudget } from "./budget";

type Colors = PluginScreenProps["theme"]["colors"];
type Choice = {
  c: Colors; title: string; onPress: () => void;
  selected?: boolean; primary?: boolean; disabled?: boolean; icon?: string;
};
const labels = {
  answer: "Answer", investigate: "Investigate", plan: "Plan", design: "Design",
  change: "Change", review: "Review", verify: "Verify",
  small: "Small", standard: "Standard", complex: "Complex",
};
const row = { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 } as const;
const limit = 24000;

function hostLabel(value: string) {
  if (/(?:glpat-|glrt-|github_pat_|gh[pousr]_|Bearer\s+)[a-z0-9_.-]{12}/i.test(value)) return "[redacted]";
  return value.replace(/[\p{Cc}\p{Bidi_Control}]/gu, " ").trim().slice(0, 100).replace(/[\uD800-\uDBFF]$/, "");
}

function Button({ c, title, onPress, selected, primary, disabled, icon }: Choice) {
  const color = primary || selected ? c.accentForeground : c.foreground;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title}
      aria-pressed={selected} accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({
        ...row, flexWrap: "nowrap", paddingHorizontal: 12, paddingVertical: 9,
        backgroundColor: primary || selected ? c.accent : c.surface2,
        opacity: disabled || pressed ? 0.55 : 1, minHeight: 39, maxWidth: "100%", borderRadius: 9,
      })}>
      {icon && <Icon name={icon} size={16} color={color} />}
      <Text style={{ fontWeight: "600", color, fontSize: 13, flexShrink: 1 }}>{title}</Text>
    </Pressable>
  );
}

function Field({ c, title, children }: { c: Colors; title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: c.foreground, fontWeight: "600", fontSize: 14 }}>{title}</Text>
      <View style={row}>{children}</View>
    </View>
  );
}

function Worker({ c, worker }: { c: Colors; worker: PreviewWorker }) {
  const muted: TextStyle = { color: c.foregroundMuted, fontSize: 13, lineHeight: 19 };
  const slash = worker.provider?.indexOf("/") ?? -1;
  const provider = worker.provider?.slice(0, slash);
  const model = worker.provider?.slice(slash + 1);
  function record(label: string, rating: PreviewWorker["rating"]) {
    return rating ? (
      <Text style={muted}>{label} · {rating.samples} ratings · {rating.firstPass} first pass · {rating.reworked} reworked · {rating.failed} failed</Text>
    ) : null;
  }
  return (
    <View style={{ backgroundColor: c.surface1, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 16, gap: 8 }}>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <Text style={{ color: c.foreground, fontSize: 17, fontWeight: "700" }}>{worker.role}</Text>
        <Text style={{ ...muted, color: worker.blocked ? c.statusWarning : c.accent }}>
          {worker.blocked ? "Needs attention" : worker.access === "sole writer" ? "Only writer" : "Review only"}
        </Text>
      </View>
      {worker.blocked ? (
        <Text style={{ ...muted, color: c.statusWarning }}>{worker.blocked}</Text>
      ) : (
        <>
          <Text style={muted}>Provider · {provider}</Text>
          {worker.remainingPct != null && <Text style={muted}>Manual budget · {worker.remainingPct}% remaining</Text>}
          <Text accessibilityLabel={"Model ID " + model} selectable
            style={{ color: c.foreground, fontSize: 15, fontWeight: "600" }}>{model}</Text>
          <Text style={muted}>{worker.reason}</Text>
          <Text style={muted}>Mode · {worker.settings?.modeId}
            {worker.settings?.thinkingOptionId ? "  ·  Reasoning · " + worker.settings.thinkingOptionId : ""}
            {worker.contextTokens ? "  ·  " + worker.contextTokens.toLocaleString() + " context" : ""}</Text>
          {record("Selected model", worker.rating)}
          {record("Previous choice", worker.baselineRating)}
          {worker.fallback && <Text selectable style={muted}>Backup · {worker.fallback.provider}</Text>}
        </>
      )}
      <Text style={{ color: c.foreground, fontSize: 13, lineHeight: 19 }}>{worker.handoff}</Text>
    </View>
  );
}

function parseRatings(text: string) {
  if (!text.trim()) return { evidence: [] };
  if (text.length > limit) return null;
  try {
    const checked = evidenceExportSchema.safeParse(JSON.parse(text));
    return checked.success ? checked.data : null;
  } catch { return null; }
}

function teamSummary(result: PreviewResult) {
  const workers = result.stages.flat();
  if (!workers.length) return "Lead only";
  const blocked = workers.filter(worker => worker.blocked).length;
  return [
    workers.length === 1 ? "1 worker" : workers.length + " workers",
    result.stages.length === 1 ? "1 stage" : result.stages.length + " stages",
    blocked ? blocked + " blocked" : "",
  ].filter(Boolean).join(" · ");
}

type PlannerProps = PluginScreenProps & { initialTask?: string; savedRatings?: boolean };
export function TeamPlanner(props: PlannerProps) {
  return <Planner key={props.host.id} {...props} />;
}

function Planner({ host, theme, layout, initialTask, savedRatings }: PlannerProps) {
  const c = theme.colors;
  const preview = useRpc(previewRpc);
  const form = useRpc(savedRatingsRpc);
  const [reading, setReading] = useState(false);
  const initial = initialTask && suggestTask(initialTask) || undefined;
  const toast = useToast();
  const [intent, setIntent] = useState<PreviewInput["intent"]>(initial?.intent ?? "change");
  const [size, setSize] = useState<PreviewInput["complexity"]>(initial?.complexity ?? "standard");
  const [ui, setUI] = useState(false);
  const [codexOnly, setCodexOnly] = useState(true);
  const [review, setReview] = useState(true);
  const [context, setContext] = useState(0);
  const [showTask, setShowTask] = useState(!!initialTask);
  const [description, setDescription] = useState(initialTask ?? "");
  const [hint, setHint] = useState("");
  const [showRatings, setShowRatings] = useState(false);
  const [text, setText] = useState("");
  const [width, setWidth] = useState(layout.compact ? 360 : 960);
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const revision = useRef(0);
  const pending = useRef(false);
  const ratings = useMemo(() => parseRatings(text), [text]);
  const hasRatings = !!ratings?.evidence.length;
  const compact = layout.compact || width < 810;
  const muted: TextStyle = { color: c.foregroundMuted, fontSize: 13, lineHeight: 19 };
  const heading: TextStyle = { color: c.foreground, fontSize: 19, fontWeight: "700" };
  const column = { flexBasis: compact ? "auto" as const : 0, flexGrow: 1, minWidth: 0, gap: 16 };
  const canDesign = ["change", "plan", "review"].includes(intent);
  const canReview = intent === "change" && size === "small" && !ui;
  const hasWorkers = intent !== "answer";
  const budget = useBudget(c, edit, codexOnly, hasWorkers);
  const invalid = hasWorkers && (!ratings || budget.invalid);
  const args: PreviewInput = {
    intent, complexity: size, codexOnly: !hasWorkers || codexOnly,
    ...(canDesign && ui ? { ui: true } : {}),
    ...(canReview && review ? { independentReview: true } : {}),
    ...(hasWorkers && context ? { minContextTokens: context } : {}),
    ...(hasWorkers && budget.limits.length ? { limits: budget.limits } : {}),
    ...(hasWorkers && hasRatings ? ratings : {}),
  };

  function edit(change: () => void) {
    revision.current++;
    setHint("");
    change();
    setResult(null);
    setFailed(false);
  }
  async function loadRatings() {
    if (reading) return;
    const version = revision.current;
    setReading(true);
    try {
      const result = evidenceExportSchema.parse(await form({}));
      if (version !== revision.current) return;
      if (!result.evidence.length) return toast.show("No recent ratings for eligible models.");
      edit(() => { setShowRatings(true); setText(JSON.stringify(result)); });
    } catch {
      if (version === revision.current) toast.error("Unable to load saved ratings from this host.");
    } finally { setReading(false); }
  }

  function suggest() {
    const task = suggestTask(description);
    if (!task) {
      setHint("No clear match. Try a short instruction like “Review MR !42” or choose a task below. Your choices are unchanged.");
      return;
    }
    edit(() => {
      setIntent(task.intent);
      setSize(task.complexity);
      setUI(task.ui);
      const scope = task.intent === "answer" ? "Lead only" : labels[task.complexity];
      setHint("Suggested " + labels[task.intent] + " · " + scope + (task.ui ? " · Includes UI" : "") + ". Adjust below before previewing.");
    });
  }
  async function check() {
    if (pending.current || (hasWorkers && (!ratings || !budget.ready()))) return;
    const request = revision.current;
    pending.current = true;
    setBusy(true);
    setResult(null);
    setFailed(false);
    try {
      const plan = await preview(args);
      if (request === revision.current) setResult(plan);
    } catch {
      if (request === revision.current) setFailed(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function copy(includeTask = false) {
    if (!result || (hasWorkers && (!ratings || !budget.ready()))) return;
    // Re-check in the actual workspace. Never interpolate model output, profile data or handoffs.
    const prompt = [
      "Use list_profiles, then preview otherhours_route in this workspace with the following inputs.",
      "Check current availability and quota. Identify any changes, blockers and cross-provider handoffs.",
      "Ask before launching workers, sharing context with another provider or editing files.",
      JSON.stringify(args),
    ].join("\n");
    try { await copyText(includeTask ? description + "\n\n" + prompt : prompt); toast.show("Copied routing request", { variant: "success" }); }
    catch { toast.error("Could not copy the request. Check clipboard permissions."); }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.surface0 }}
      onLayout={e => { if (e.nativeEvent.layout.width > 0) setWidth(e.nativeEvent.layout.width); }}
      contentContainerStyle={{ alignItems: "center", padding: compact ? 14 : 26, paddingBottom: 48 }}>
      <View style={{ width: "100%", maxWidth: 1060, gap: 22 }}>
        <View style={{ gap: 6 }}>
          <Text numberOfLines={1} style={{ color: c.accent, fontWeight: "600", fontSize: 13 }}>Orchestrator  ·  {hostLabel(host.label)}</Text>
          <Text accessibilityRole="header" style={{ ...heading, fontSize: 30, letterSpacing: -0.8 }}>Team planner</Text>
          <Text style={muted}>Preview the stages and models for a task. This screen never launches workers or starts a chat.</Text>
        </View>
        <View style={{ flexDirection: compact ? "column" : "row", gap: 22, alignItems: compact ? "stretch" : "flex-start" }}>
          <View style={{ ...column, borderRadius: 16, backgroundColor: c.surface1, padding: compact ? 14 : 20, gap: 20 }}>
            <View style={{ gap: 8 }}>
              <View style={row}>
                <Button c={c} title={showTask ? "Close description" : "Describe task"} selected={showTask}
                  onPress={() => { setShowTask(!showTask); setDescription(""); setHint(""); }} />
              </View>
              {showTask && <>
                <Text style={muted}>Suggest fills in the choices below using local keyword rules. Preview keeps this text on your device. Close this field to clear it.</Text>
                <TextInput accessibilityLabel="Task description" value={description}
                  onChangeText={next => edit(() => setDescription(next))}
                  placeholder="Fix the spacing on the login button" placeholderTextColor={c.foregroundMuted} multiline
                  autoCapitalize="none" autoCorrect={false} spellCheck={false} maxLength={taskLengthLimit + 1}
                  style={{ height: 74, borderRadius: 9, color: c.foreground, backgroundColor: c.surface0,
                    padding: 12, fontSize: 14, textAlignVertical: "top" }} />
                <View style={row}>
                  <Button c={c} title="Suggest" onPress={suggest}
                    disabled={!description.trim() || description.length > taskLengthLimit} />
                </View>
                {description.length > taskLengthLimit ?
                  <Text accessibilityLiveRegion="polite" style={{ ...muted, color: c.statusWarning }}>Use at most {taskLengthLimit} characters.</Text> :
                  !!hint && <Text accessibilityLiveRegion="polite" style={muted}>{hint}</Text>}
              </>}
            </View>
            <Field c={c} title="Task">
              {intents.map(value => <Button key={value} c={c} title={labels[value]} selected={intent === value}
                onPress={() => edit(() => setIntent(value))} />)}
            </Field>
            {hasWorkers && <>
              <Field c={c} title="Complexity">
                {complexities.map(value => <Button key={value} c={c} title={labels[value]} selected={size === value}
                  onPress={() => edit(() => setSize(value))} />)}
              </Field>
              <Field c={c} title="Minimum context">
                {[0, 32000, 128000, 256000].map(value => (
                  <Button key={value} c={c} title={value ? value / 1000 + "k" : "Any"} selected={context === value}
                    onPress={() => edit(() => setContext(value))} />
                ))}
              </Field>
              <View style={{ gap: 9 }}>
                <Field c={c} title="Routing">
                  {canDesign && <Button c={c} title="Includes UI" selected={ui} onPress={() => edit(() => setUI(!ui))} />}
                  {canReview && <Button c={c} title="Independent review" selected={review}
                    onPress={() => edit(() => setReview(!review))} />}
                  <Button c={c} title="Codex only" selected={codexOnly} onPress={() => edit(() => setCodexOnly(!codexOnly))} />
                </Field>
                <Text style={muted}>{codexOnly ? "Only Codex models are eligible." :
                  "Configured design, review and verification roles may use Antigravity."}</Text>
              </View>
              {budget.controls}
              <View style={{ gap: 8 }}>
                <View style={row}>
                  {savedRatings && !text && <Button c={c} title={reading ? "Loading ratings…" : "Load saved ratings"}
                    disabled={reading} onPress={loadRatings} />}
                  <Button c={c} icon="ChartBar" title={showRatings ? "Remove ratings" : "Add ratings"}
                    onPress={() => edit(() => { setShowRatings(!showRatings); setText(""); })} />
                </View>
                {showRatings && <>
                  <Text style={muted}>Paste the JSON from Agent Usage → Form → Export. Preview sends these totals to this host.</Text>
                  <TextInput accessibilityLabel="Model ratings" value={text} onChangeText={next => edit(() => setText(next))}
                    placeholder="Paste aggregate JSON" placeholderTextColor={c.foregroundMuted} multiline
                    autoCapitalize="none" autoCorrect={false} spellCheck={false} maxLength={limit + 1}
                    style={{ height: 92, borderRadius: 9, color: c.foreground, backgroundColor: c.surface0,
                      padding: 12, fontSize: 13, textAlignVertical: "top" }} />
                  <Text style={{ ...muted, color: ratings ? c.foregroundMuted : c.statusWarning }}>
                    {ratings ? ratings.evidence.length + " rows. At least five recent ratings per role and model can affect routing."
                      : "Invalid export. Paste only the complete JSON or remove ratings."}
                  </Text>
                </>}
              </View>
            </>}
            <View style={row}>
              <Button c={c} primary title={busy ? "Checking…" : "Preview team"} icon="Users"
                onPress={check} disabled={busy || invalid} />
            </View>
          </View>
          <View style={column}>
            <Text accessibilityRole="header" style={heading}>Lineup</Text>
            {!result && <Text style={{ ...muted, color: failed ? c.statusWarning : c.foregroundMuted }}>
              {failed ? "Could not read the host catalog. Check the connection and try again." :
               busy ? "Checking the available profiles and models…" :
               "Preview uses this host’s profiles and provider catalog. Your workspace and remaining quota may change the choice."}
            </Text>}
            {result && <>
              <Text style={{ color: c.foreground, fontSize: 15, fontWeight: "600" }}>{teamSummary(result)}</Text>
              <Text style={muted}>{result.guidance}</Text>
              {result.stages.map((stage, i) => (
                <View key={i} style={{ gap: 10 }}>
                  <Text style={{ color: c.accent, fontSize: 13, fontWeight: "700" }}>
                    Stage {i + 1}{stage.length > 1 ? "  ·  Parallel" : ""}
                  </Text>
                  {stage.map(worker => <Worker key={worker.role} c={c} worker={worker} />)}
                </View>
              ))}
              <Text style={muted}>
                Paste the request alongside your task in a marked Orchestrator chat. The lead can recheck this workspace and quota.
                {args.evidence ? " Your aggregate ratings will be included." : ""}
                {args.limits ? " Your manual budget percentages and timestamps will be included." : ""}
              </Text>
              <View style={row}>
                <Button c={c} title={args.evidence ? "Copy request with ratings" : "Copy routing request"} icon="Copy" onPress={() => copy()} disabled={invalid} />
                {initialTask && description === initialTask && <Button c={c} title="Copy task and routing request"
                  icon="Copy" onPress={() => copy(true)} disabled={invalid} />}
              </View>
            </>}
          </View>
        </View>
      </View>
    </ScrollView>
  );
}
