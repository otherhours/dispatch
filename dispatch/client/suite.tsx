import { useState } from "react";
import { Pressable, ScrollView, Switch, Text, View } from "react-native";
import { useSettings, type PluginScreenProps, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { dispatchVersion } from "../shared/version";
import { moduleSettings, type Feature, type ModuleStatus, type Modules } from "../shared/modules";
import { DispatchScreen } from "./screen";
import { Goals } from "./goals";
import { TeamPlanner } from "./orchestrator/planner";
import { UsageScreen } from "./usage/screen";
import { FormScreen } from "./usage/form";
import { ConfigScreen } from "./usage/config";
import type { AssistantViews } from "./bots/index";

type Colors = PluginSurfaceProps["theme"]["colors"];
type Section = "modules" | "bots" | "usage";
type Suite = { status: ModuleStatus; assistants: AssistantViews; settings: (page: Section) => void };
const labels = { goals: "Goals", inbox: "Inbox", planner: "Team planner", bots: "Assistants", usage: "Usage", form: "Ratings", modules: "Modules", settings: "Settings" };
type Tab = keyof typeof labels;
function Tabs({ c, tabs, current, select }: { c: Colors; tabs: Tab[]; current: Tab; select(tab: Tab): void }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, padding: 12,
    backgroundColor: c.surface0, borderBottomWidth: 1, borderColor: c.border }}>
    {tabs.map(id => <Pressable key={id} accessibilityRole="button" accessibilityLabel={labels[id]}
      accessibilityState={{ selected: current === id }} onPress={() => select(id)}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, borderRadius: 9, paddingHorizontal: 13, paddingVertical: 10,
        backgroundColor: current === id ? c.accent : c.surface1 })}>
      <Text style={{ fontWeight: "600", fontSize: 13, color: current === id ? c.accentForeground : c.foreground }}>{labels[id]}</Text>
    </Pressable>)}
  </View>;
}

export function Home({ screen, suite }: { screen: PluginScreenProps; suite: Suite }) {
  const { active, issue, conflicts } = suite.status;
  const { Directory } = suite.assistants;
  const [{ tab, task }, navigate] = useState<{ tab: Tab; task?: string }>({ tab: active.planner ? "goals" : "inbox" });
  const tabs: Tab[] = active.planner ? ["goals", "inbox"] : ["inbox"];
  if (active.planner) tabs.push("planner");
  if (active.bots && Directory) tabs.push("bots");
  if (active.usage) tabs.push("usage", "form");
  tabs.push("settings");
  const c = screen.theme.colors;
  const select = (id: Tab) => {
    if (id === "settings") suite.settings("modules");
    else if (tab !== id) navigate({ tab: id });
  };
  return <View style={{ flex: 1, backgroundColor: c.surface0 }}>
    <Tabs c={c} tabs={tabs} current={tab} select={select} />
    {tab === "goals" && active.planner && <Goals {...screen} assistants={active.bots && Directory ? () => navigate({ tab: "bots" }) : undefined} />}
    {tab === "inbox" && !!(issue || conflicts.length) && <Text style={{ color: c.statusWarning, padding: 12 }}>
      Some modules are inactive. Open Settings for details.
    </Text>}
    {tab === "inbox" && <DispatchScreen {...screen} gitlab={active.gitlab}
      plan={active.planner ? text => navigate({ tab: "planner", task: text }) : undefined} />}
    {tab === "planner" && active.planner && <TeamPlanner {...screen} initialTask={task} savedRatings={active.usage} />}
    {tab === "bots" && active.bots && Directory && <ScrollView contentContainerStyle={{ padding: 18, gap: 10 }}>
      <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 26, color: c.foreground }}>Assistants</Text>
      <Text style={{ fontSize: 14, color: c.foregroundMuted }}>Open a bot to chat. Use its menu for memory, skills and scheduled tasks.</Text>
      <Directory {...screen} />
    </ScrollView>}
    {tab === "usage" && active.usage && <UsageScreen {...screen} />}
    {tab === "form" && active.usage && <FormScreen {...screen} />}
  </View>;
}

const features: [Feature, string, string][] = [
  ["gitlab", "GitLab", "Check allowlisted merge requests and failed jobs on demand using glab."],
  ["planner", "Team planner", "Run and schedule goals in dedicated worktrees. Includes previews, model suggestions and the routing tool. Disabling stops coordination, not existing agents."],
  ["composer", "Composer and handoffs", "Prepare drafts and capture the next pause in an open handoff panel."],
  ["bots", "Assistants", "Reuse local Bots data, private memory, mail and integrations. Existing tasks and background workers may resume. Review approvals before using the bot. Automatic extraction starts off."],
  ["usage", "Usage and ratings", "Read local agent logs and saved ratings. Existing remote collectors may reconnect over SSH."],
];

function Choices({ surface, state }: { surface: PluginSurfaceProps; state: ModuleStatus }) {
  const c = surface.theme.colors;
  const prefs = useSettings(moduleSettings);
  const [edited, edit] = useState<{ values: Modules; revision: string }>();
  const text = { color: c.foregroundMuted, fontSize: 14, lineHeight: 20 };
  const button = (title: string, run: () => void, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={run}
      style={{ backgroundColor: c.accent, padding: 12, borderRadius: 9, alignSelf: "flex-start", opacity: disabled ? 0.5 : 1 }}>
      <Text style={{ color: c.accentForeground, fontWeight: "600" }}>{title}</Text>
    </Pressable>
  );
  if (prefs.status === "loading") return <Text style={text}>Loading modules…</Text>;
  if (prefs.status !== "ready") return <View style={{ padding: 18, gap: 10 }}>
    <Text style={text}>Could not read module settings. Check the host configuration before retrying.</Text>
    {button("Retry", () => void prefs.reload())}
  </View>;
  const values = edited?.values ?? prefs.values;
  const dirty = features.some(([id]) => values[id] !== prefs.values[id]);
  const changed = features.some(([id]) => prefs.values[id] !== state.active[id]);
  const stale = !!edited && edited.revision !== prefs.revision;
  const save = async () => {
    if (!edited || stale || prefs.saving) return;
    if (await prefs.save(edited.values, edited.revision)) edit(undefined);
  };
  return <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, alignItems: "center" }}>
    <View style={{ gap: 12, width: "100%", maxWidth: 760 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
        <Text accessibilityRole="header" style={{ flexGrow: 1, fontSize: 23, fontWeight: "700", color: c.foreground }}>Dispatch modules</Text>
        <Text selectable style={text}>Dispatch v{dispatchVersion}</Text>
      </View>
      <Text style={text}>Settings apply to everyone on this host. The inbox stays available. Finish active work before reloading.</Text>
      {state.issue && <Text style={{ ...text, color: c.statusWarning }}>Dispatch could not verify the host configuration at startup. Check the files and reload.</Text>}
      {state.conflicts.length > 0 && <Text style={{ ...text, color: c.statusWarning }}>
        Standalone plugins are still enabled. Disable them before reloading Dispatch to avoid duplicate workers.
      </Text>}
      {features.map(([key, title, hint]) => {
        const conflict = state.conflicts.some(name => name === key);
        return <View key={key} style={{ backgroundColor: c.surface1, padding: 15, borderRadius: 12, gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text style={{ flex: 1, color: c.foreground, fontSize: 16, fontWeight: "600" }}>{title}</Text>
            <Text style={{ color: conflict ? c.statusWarning : state.active[key] ? c.statusSuccess : c.foregroundMuted, fontSize: 12 }}>
              {conflict ? "Standalone" : state.active[key] ? "Active" : "Off"}
            </Text>
            <Switch accessibilityLabel={title} value={values[key]} disabled={prefs.saving || stale}
              onValueChange={value => edit({ values: { ...values, [key]: value }, revision: prefs.revision })} />
          </View>
          <Text style={text}>{hint}</Text>
        </View>;
      })}
      {(prefs.saveError || stale) && <Text style={{ ...text, color: c.statusWarning }}>Settings changed or could not be saved. Reload and review them again.</Text>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {button("Save modules", () => void save(), !dirty || stale || prefs.saving)}
        {(edited || prefs.saveError) && button("Discard and reload", () => { edit(undefined); void prefs.reload(); }, prefs.saving)}
      </View>
      <Text style={{ ...text, color: changed ? c.statusWarning : c.foregroundMuted }}>
        {changed ? "Saved and active modules differ. " : ""}After saving, run this on the daemon host to apply changes.
      </Text>
      <Text selectable style={{ color: c.foreground, fontSize: 14 }}>paseo plugin reload otherhours-dispatch</Text>
    </View>
  </ScrollView>;
}

export function Settings({ surface, suite, initial }: { surface: PluginSurfaceProps; suite: Suite; initial: Section }) {
  const [page, select] = useState<Section>(initial);
  const tabs: Section[] = ["modules"];
  const { Settings: BotSettings } = suite.assistants;
  if (suite.status.active.bots && BotSettings) tabs.push("bots");
  if (suite.status.active.usage) tabs.push("usage");
  const current = tabs.includes(page) ? page : "modules";
  return <View style={{ flex: 1, backgroundColor: surface.theme.colors.surface0 }}>
    <Tabs c={surface.theme.colors} current={current} tabs={tabs} select={id => {
      if (id === "modules" || id === "usage" || id === "bots") select(id);
    }} />
    {current === "modules" && <Choices surface={surface} state={suite.status} />}
    {current === "bots" && BotSettings && <BotSettings {...surface} />}
    {current === "usage" && <ConfigScreen {...surface} />}
  </View>;
}

export function Pending({ surface, retry }: { surface: PluginSurfaceProps; retry?: () => void }) {
  return <View style={{ padding: 20, gap: 12 }}>
    <Text style={{ color: surface.theme.colors.foreground }}>{retry ? "Could not load Dispatch modules." : "Loading Dispatch…"}</Text>
    {retry && <Pressable accessibilityRole="button" accessibilityLabel="Retry" onPress={retry}>
      <Text style={{ color: surface.theme.colors.accent }}>Retry</Text>
    </Pressable>}
  </View>;
}
