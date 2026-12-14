import {
  useAgent, useAgents, useWorkspace, useRpc, openExternalUrl,
  type AgentRef, type PluginScreenProps,
} from "@getpaseo/plugin/client";
import { copyText, Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { display } from "../shared/display";
import { dispatchRpc, failuresRpc } from "../shared/rpc";
import type { DispatchSnapshot, FailureResult, ProjectSnapshot } from "../shared/types";
import {
  briefing, buildReviews, failureTarget, handoff, investigationDraft, jobLink, labels, lanes, mrLink, sessionSignal,
  type Counts, type Lane, type Review,
} from "./queue";

type Colors = PluginScreenProps["theme"]["colors"];
type Filter = Lane | "all";
type Styled = { c: Colors };
const filters: Filter[] = ["all", ...lanes];
const schemes = {
  attention: { icon: "CircleAlert", color: "statusWarning" },
  running: { icon: "Activity", color: "accent" },
  review: { icon: "ListChecks", color: "foregroundMuted" },
  all: { icon: "Layers", color: "foreground" },
} as const;

function Action({ c, label, name, icon, onPress, disabled = false, primary = false }: Styled & {
  label: string; name?: string; icon: string; onPress: () => void; disabled?: boolean; primary?: boolean;
}) {
  const color = primary ? c.accentForeground : c.foreground;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name ?? label}
      accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: "flex-start", flexDirection: "row", alignItems: "center", justifyContent: "center",
        gap: 6, borderRadius: 9, paddingHorizontal: 12, minHeight: 38, paddingVertical: 8,
        backgroundColor: primary ? c.accent : c.surface2, opacity: disabled || pressed ? 0.6 : 1,
      })}>
      <Icon name={icon} size={15} color={color} />
      <Text style={{ fontSize: 13, fontWeight: "600", color }}>{label}</Text>
    </Pressable>
  );
}

function Muted({ c, children }: Styled & { children: ReactNode }) {
  return <Text style={{ color: c.foregroundMuted, fontSize: 13, lineHeight: 19 }}>{children}</Text>;
}

function Section({ c, title, icon, note, children, action, compact }: Styled & {
  title: string; icon: string; note: string; children: ReactNode; action?: ReactNode; compact: boolean;
}) {
  return (
    <View style={{ flexGrow: 1, flexBasis: compact ? "auto" : 0, minWidth: 0, gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between",
        gap: 10, flexWrap: "wrap", minHeight: 44 }}>
        <View style={{ gap: 3 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <Icon name={icon} size={18} color={c.accent} />
            <Text accessibilityRole="header" style={{ color: c.foreground, fontSize: 17, fontWeight: "700" }}>
              {title}
            </Text>
          </View>
          <Muted c={c}>{note}</Muted>
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

function Panel({ c, children }: Styled & { children: ReactNode }) {
  return (
    <View style={{ padding: 16, gap: 10, borderWidth: 1, borderColor: c.border,
      borderRadius: 14, backgroundColor: c.surface1 }}>
      {children}
    </View>
  );
}

function Status({ c, lane, text, detail }: Styled & { lane: Lane; text: string; detail: string }) {
  const { icon } = schemes[lane];
  const color = text === "Checks passed" ? "statusSuccess" : schemes[lane].color;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 8, rowGap: 5 }}>
      <Icon name={icon} size={15} color={c[color]} />
      <Text style={{ color: c[color], fontSize: 13, fontWeight: "700" }}>{text}</Text>
      <Text numberOfLines={1} style={{ flexShrink: 1, color: c.foregroundMuted, fontSize: 13 }}>{detail}</Text>
    </View>
  );
}

function AgentRow({ c, agentRef, navigation, number }: Styled & {
  agentRef: AgentRef; number: number; navigation: PluginScreenProps["navigation"];
}) {
  const agent = useAgent(agentRef);
  return agent && agent.hostId === agentRef.hostId ? (
    <AgentDetails c={c} number={number} agent={agent} navigation={navigation} />
  ) : null;
}

function AgentDetails({ c, agent, navigation, number }: Styled & {
  agent: import("@getpaseo/plugin").PluginAgentSnapshot; number: number; navigation: PluginScreenProps["navigation"];
}) {
  const workspace = useWorkspace(agent.workspace);
  const signal = sessionSignal(agent);
  if (!signal) return null;
  const local = workspace?.hostId === agent.hostId ? workspace : null;
  const title = display(local?.projectDisplayName || "", 120) || "Workspace";
  const summary = [agent.provider, agent.model, local?.branch].map(value => display(value || "", 160))
    .filter(Boolean).join("  ·  ");
  return (
    <Panel c={c}>
      <Status c={c} lane={signal.lane} text={signal.label} detail={(agent.parentAgentId ? "Worker #" : "Agent #") + number} />
      <View style={{ gap: 4 }}>
        <Text numberOfLines={2} style={{ color: c.foreground, fontSize: 16, fontWeight: "600" }}>{title}</Text>
        <Text numberOfLines={2} selectable style={{ fontSize: 13, lineHeight: 18, color: c.foregroundMuted }}>
          {summary}
        </Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        {navigation && <Action c={c} label="Open agent" name={"Open agent " + number} icon="ArrowUpRight"
          onPress={() => navigation.openAgent({ agentId: agent.id, serverId: agent.hostId })} />}
        {local?.diffStat && (
          <Text style={{ fontSize: 12, fontVariant: ["tabular-nums"], color: c.foregroundMuted }}>
            Workspace  +{local.diffStat.additions}  −{local.diffStat.deletions}
          </Text>
        )}
      </View>
    </Panel>
  );
}

function MergeCard({ c, review, copy, plan }: Styled & { plan?: (text: string) => void; review: Review; copy: (text: string) => void }) {
  const { project, item, signal, dependentIds } = review;
  const ref = `${project}!${item.iid}`;
  const toast = useToast();
  const inspect = useRpc(failuresRpc);
  const target = failureTarget(review);
  const pending = useRef(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<FailureResult | null>(null);
  async function investigate() {
    if (!target || pending.current) return;
    pending.current = true;
    setChecking(true);
    setResult(null);
    try { setResult(await inspect(target)); }
    catch { setResult({ issue: "unavailable", jobs: [], truncated: false }); }
    finally { pending.current = false; setChecking(false); }
  }
  async function open(link: string) {
    try { await openExternalUrl(link); }
    catch { toast.error("Could not open GitLab on this device."); }
  }
  return (
    <Panel c={c}>
      <Status c={c} lane={signal.lane} text={signal.label} detail={ref} />
      <View style={{ gap: 5 }}>
        <Text style={{ color: c.foreground, fontSize: 16, lineHeight: 22, fontWeight: "600" }}
          numberOfLines={3}>{item.title || "Untitled merge request"}</Text>
        <Text selectable style={{ color: c.foregroundMuted, fontSize: 13, lineHeight: 19 }} numberOfLines={2}>
          {item.source}  →  {item.target}
        </Text>
        {dependentIds.length > 0 && (
          <Text style={{ color: c.statusWarning, fontSize: 13, lineHeight: 19 }}>
            Check {dependentIds.map(id => "!" + id).join(", ")} before merging this branch.
          </Text>
        )}
        <Muted c={c}>{signal.advice}</Muted>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <Action c={c} label="Open MR" name={`Open ${ref}`} icon="ArrowUpRight"
          onPress={() => open(mrLink(project, item.iid))} />
        <Action c={c} label="Copy handoff" name={`Copy handoff for ${ref}`} icon="Copy"
          onPress={() => copy(handoff(review))} />
        {plan && <Action c={c} label="Plan review" name={'Plan review for ' + ref} icon="Users"
          onPress={() => plan(handoff(review))} />}
        {item.pipelineId && (
          <Action c={c} label="Pipeline" name={`Pipeline for ${ref}`} icon="Workflow"
            onPress={() => open(`https://gitlab.com/${project}/-/pipelines/${item.pipelineId}`)} />
        )}
        {target && (result && !result.issue ? (
          <Action c={c} label="Hide jobs" name={`Hide jobs for ${ref}`} icon="ChevronUp"
            onPress={() => setResult(null)} />
        ) : (
          <Action c={c} primary label={checking ? "Checking…" : "Investigate CI"} name={`Investigate CI for ${ref}`}
            icon="Workflow" disabled={checking || result?.issue === "stale"} onPress={investigate} />
        ))}
      </View>
      {item.pipeline === "failed" && !target &&
        <Muted c={c}>Open the MR to inspect this pipeline. Dispatch could not verify it in this project.</Muted>}
      {target && result && (
        <View style={{ gap: 9, paddingTop: 12, borderTopWidth: 1, borderColor: c.border }}>
          {result.issue === "stale" ? <Muted c={c}>The MR, pipeline or project list changed. Refresh GitLab.</Muted>
            : result.issue === "busy" ? <Muted c={c}>Another job check is running. Try again when it finishes.</Muted>
            : result.issue === "unavailable" ? <Muted c={c}>Job details unavailable. Check pipeline access in GitLab.</Muted>
            : !result.jobs.length ? <Muted c={c}>No failed jobs visible. Check the pipeline in GitLab.</Muted>
            : result.jobs.map(job => (
              <View key={job.id} style={{ gap: 5 }}>
                <Text numberOfLines={2} style={{ color: c.foreground, fontSize: 14, fontWeight: "600" }}>
                  {display(job.name, 100)}
                </Text>
                <Muted c={c}>{[display(job.stage, 48), job.allowed ? "Allowed failure" : "Failed",
                  job.exitCode !== undefined && `Exit ${job.exitCode}`].filter(Boolean).join(" · ")}</Muted>
                <Action c={c} label={`Job #${job.id}`} name={`Open job ${job.id} for ${ref}`} icon="ArrowUpRight"
                  onPress={() => open(jobLink(project, job.id))} />
              </View>
            ))}
          {!result.issue && result.truncated && <Muted c={c}>More failed jobs are available in GitLab.</Muted>}
          {result.issue !== "stale" && result.issue !== "busy" && (
            <>
            {plan && <Action c={c} primary label="Plan investigation" name={'Plan investigation for ' + ref} icon="Users"
              onPress={() => plan(investigationDraft(review, result))} />}
            <Action c={c} label="Copy investigation" name={`Copy investigation for ${ref}`} icon="Copy"
              onPress={() => copy(investigationDraft(review, result))} />
            </>
          )}
        </View>
      )}
    </Panel>
  );
}

const errors = {
  "missing-cli": "Install glab on the daemon host and check its PATH.",
  "unavailable": "Check the project path, network, and glab login on the host.",
  "invalid": "Check projects.json or PASEO_DISPATCH_PROJECTS on the daemon host.",
  "timeout": "GitLab took too long. Refresh to try again.",
} as const;

function ProjectIssue({ c, project }: Styled & { project: ProjectSnapshot }) {
  if (!project.issue && !project.truncated) return null;
  return (
    <View style={{ borderLeftWidth: 3, borderLeftColor: c.statusWarning, paddingLeft: 12, gap: 3 }}>
      <Text style={{ color: c.foreground, fontWeight: "600" }}>{project.project}</Text>
      <Muted c={c}>{project.issue ? errors[project.issue] : "Showing the 12 most recently updated requests."}</Muted>
    </View>
  );
}

function FilterBar({ c, counts, compact, filter, onSelect }: Styled & {
  counts: Counts; compact: boolean; filter: Filter; onSelect: (next: Filter) => void;
}) {
  return (
    <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
      {filters.map(f => {
        const total = f === "all" ? counts.attention + counts.review + counts.running : counts[f];
        const active = filter === f;
        const name = f === "all" ? "All" : labels[f];
        const { color, icon } = schemes[f];
        return (
          <Pressable key={f} accessibilityRole="button" accessibilityLabel={name + ", " + total} aria-pressed={active}
            accessibilityState={{ selected: active }} onPress={() => onSelect(f)}
            style={({ pressed }) => ({
              flexBasis: compact ? "46%" : 0, flexGrow: 1, minWidth: 0,
              flexDirection: "row", gap: 7, borderRadius: 12, justifyContent: "space-between",
              alignItems: "center", paddingHorizontal: compact ? 12 : 16, paddingVertical: 14,
              backgroundColor: active || pressed ? c.surface2 : c.surface1,
              borderWidth: 1, borderColor: active ? c.accent : c.border,
            })}>
            {!compact && <Icon name={icon} color={c[color]} size={17} />}
            <Text style={{ flexGrow: 1, flexShrink: 1, fontSize: 13, color: c.foreground, fontWeight: "600" }}>{name}</Text>
            <Text style={{ fontSize: 21, color: c[color], fontWeight: "700", fontVariant: ["tabular-nums"] }}>
              {total}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type InboxProps = PluginScreenProps & { gitlab?: boolean; plan?: (text: string) => void };
export function DispatchScreen(props: InboxProps) {
  // Host navigation can reuse a screen. Never reuse a previous host's GitLab data.
  return <Board key={props.host.id} {...props} />;
}

function Board({ host, theme, navigation, layout, gitlab = true, plan }: InboxProps) {
  const c = theme.colors;
  const toast = useToast();
  const check = useRpc(dispatchRpc);
  const [filter, setFilter] = useState<Filter>("all");
  const [snapshot, setSnapshot] = useState<DispatchSnapshot | null>(null);
  // A refresh invalidates detail panels even when the next snapshot arrives in the same render.
  const [generation, setGeneration] = useState(0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(layout.compact ? 360 : 960);
  const [agentLimit, setAgentLimit] = useState(0);
  const [mrLimit, setMrLimit] = useState(10);
  const compact = layout.compact || width < 740;
  const visibleAgents = agentLimit || (compact ? 2 : 10);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const groups = useAgents({
    hosts: [host.id],
    where: a => sessionSignal(a) !== null,
    groupBy: a => sessionSignal(a)?.lane ?? [],
    orderBy: (a, b) => (sessionSignal(a)?.priority ?? 9) - (sessionSignal(b)?.priority ?? 9) ||
      (b.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? "") || a.id.localeCompare(b.id),
  });
  const allReviews = useMemo(() => buildReviews(snapshot), [snapshot]);
  const counts: Counts = { attention: 0, running: 0, review: 0 };
  // Stable for the life of this board, even as providers reorder tasks or a filter hides one.
  const [numbers, setNumbers] = useState(() => new Map<string, number>());
  let lineup = numbers;
  const agents: AgentRef[] = [];
  for (const lane of lanes) {
    const refs = groups.find(g => g.key === lane)?.items ?? [];
    for (const ref of refs) {
      if (lineup.has(ref.key)) continue;
      if (lineup === numbers) lineup = new Map(numbers);
      lineup.set(ref.key, lineup.size + 1);
    }
    counts[lane] += refs.length;
    if (filter === "all" || lane === filter) agents.push(...refs);
  }
  if (lineup !== numbers) setNumbers(lineup);
  for (const r of allReviews) counts[r.signal.lane]++;
  const reviews = allReviews.filter(r => filter === "all" || r.signal.lane === filter);

  async function refresh() {
    if (inFlight.current) return;
    inFlight.current = true;
    // Do not keep stale or newly deauthorized projects visible while checking access.
    setSnapshot(null);
    setGeneration(g => g + 1);
    setLoading(true);
    setFailed(false);
    try {
      const result = await check({});
      if (mounted.current) setSnapshot(result);
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      inFlight.current = false;
      if (mounted.current) setLoading(false);
    }
  }

  async function copy(text: string) {
    try { await copyText(text); toast.show("Copied to clipboard", { variant: "success" }); }
    catch { toast.error("Clipboard unavailable. Check device permissions."); }
  }

  const unchecked = !snapshot && !failed;
  const gitLabel = unchecked ? "Check GitLab" : "Refresh GitLab";
  const note = loading ? "Checking GitLab…" : failed ? "Connection unavailable" : snapshot?.projects.length
    ? "As of " + new Date(snapshot.checkedAt).toLocaleString(undefined, {
        month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
      })
    : "On demand";
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.surface0 }}
      onLayout={e => { if (e.nativeEvent.layout.width > 0) setWidth(e.nativeEvent.layout.width); }}
      contentContainerStyle={{ alignItems: "center", padding: compact ? 14 : 26, paddingBottom: 52 }}>
      <View style={{ width: "100%", maxWidth: 1120, gap: compact ? 18 : 24 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <View style={{ flexShrink: 1, gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
              <Icon name="RadioTower" size={15} color={c.accent} />
              <Text numberOfLines={1} style={{ color: c.accent, flexShrink: 1, fontSize: 12, fontWeight: "700", letterSpacing: 0.5 }}>
                {display(host.label, 100)}
              </Text>
            </View>
            <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: "700", letterSpacing: -0.9, color: c.foreground }}>
              Dispatch
            </Text>
          </View>
          <Action c={c} label="Copy briefing" icon="ClipboardList" disabled={loading}
            onPress={() => copy(briefing(counts, allReviews, snapshot, failed))} />
        </View>
        <FilterBar c={c} compact={compact} filter={filter} counts={counts}
          onSelect={f => { setFilter(f); setAgentLimit(0); setMrLimit(10); }} />
        <View style={{ flexDirection: compact ? "column" : "row", gap: compact ? 24 : 20, alignItems: compact ? "stretch" : "flex-start" }}>
          <Section c={c} compact={compact} title="Agent activity" icon="Bot" note="Live on this host">
            {agents.slice(0, visibleAgents).map(ref => (
              <AgentRow key={ref.key} c={c} agentRef={ref} number={lineup.get(ref.key)!} navigation={navigation} />
            ))}
            {!agents.length && <Panel c={c}><Muted c={c}>{filter === "all"
              ? "No active agents or pending decisions. New activity appears here automatically."
              : "No agents in this view."}</Muted></Panel>}
            {agents.length > visibleAgents && (
              <Action c={c} label="More agents" icon="ChevronDown" onPress={() => setAgentLimit(visibleAgents + 10)} />
            )}
          </Section>
          {gitlab && <Section c={c} compact={compact} title="Merge requests" icon="GitPullRequest" note={note}
            action={<Action c={c} primary={unchecked} label={gitLabel} disabled={loading}
              icon="RefreshCw" onPress={refresh} />}>
            {failed && <Panel c={c}><Muted c={c}>Could not load GitLab. Check the daemon and refresh.</Muted></Panel>}
            {unchecked && !loading && (
              <Panel c={c}>
                <Text style={{ color: c.foreground, fontWeight: "600", fontSize: 16 }}>Bring in GitLab</Text>
                <Muted c={c}>Check open requests in the projects allowed by this host. Each check is read-only.</Muted>
              </Panel>
            )}
            {snapshot && !snapshot.projects.length && (
              <Panel c={c}>
                <Text style={{ color: c.foreground, fontWeight: "600" }}>Choose projects on the daemon host</Text>
                <Muted c={c}>Sign in with glab for gitlab.com. Save up to six projects in this file under your Paseo home, then refresh.</Muted>
                <Text selectable style={{ color: c.foreground, fontSize: 13 }}>plugin-data/otherhours-dispatch/projects.json</Text>
                <Text selectable style={{ color: c.accent, fontSize: 13 }}>{'["group/project"]'}</Text>
              </Panel>
            )}
            {snapshot?.projects.map(p => <ProjectIssue key={p.project} c={c} project={p} />)}
            {snapshot?.projects.some(p => !p.issue) && !reviews.length && (
              <Panel c={c}><Muted c={c}>{filter === "all"
                ? "No open requests in the projects checked." : "No merge requests in this view."}</Muted></Panel>
            )}
            {reviews.slice(0, mrLimit).map(review => (
              <MergeCard key={generation + ":" + review.project + "!" + review.item.iid} c={c} review={review} copy={copy} plan={plan} />
            ))}
            {reviews.length > mrLimit && <Action c={c} label="More requests" icon="ChevronDown" onPress={() => setMrLimit(n => n + 10)} />}
          </Section>}
        </View>
      </View>
    </ScrollView>
  );
}
