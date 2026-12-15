import { useAgent, useRpc, useWorkspace, type PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";
import { Platform, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { BOT_METADATA_KEY } from "../../shared/bots/bots";
import { DELEGATION_BOT_KEY } from "../../shared/bots/delegation";
import { briefLimit, projectTeam, type ProjectTeam, type TeamSettings } from "../../shared/bots/project-team";
import { Button, Portrait, UiMetrics } from "./ui";

export function ProjectTeamPanel({ params, host, workspaceId, theme, layout }: PluginAgentPanelProps) {
  const agent = useAgent(params.agentId);
  const workspace = useWorkspace(workspaceId);
  if (!agent || agent.id !== params.agentId || agent.hostId !== host.id || agent.workspaceId !== workspaceId ||
      agent.background || agent.status === "closed" || agent.parentAgentId ||
      agent.metadata?.[BOT_METADATA_KEY] || agent.metadata?.[DELEGATION_BOT_KEY] ||
      !workspace || workspace.id !== workspaceId || workspace.hostId !== host.id || workspace.background ||
      !workspace.projectId) {
    return <Text style={{ color: theme.colors.foregroundMuted, padding: 16 }}>Open a main project chat to manage its team.</Text>;
  }
  return <UiMetrics compact={layout.compact}><Team key={JSON.stringify([host.id, workspaceId, workspace.projectId, agent.id])}
    theme={theme} name={workspace.projectDisplayName || "Project team"} workspaceId={workspaceId} projectId={workspace.projectId} /></UiMetrics>;
}

function Team({ theme, name, workspaceId, projectId }: {
  theme: PluginAgentPanelProps["theme"]; name: string; workspaceId: string; projectId: string;
}) {
  const c = theme.colors;
  const invoke = useRpc(projectTeam);
  const [data, setData] = useState<ProjectTeam>();
  const [draft, setDraft] = useState<TeamSettings>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [reload, setReload] = useState(0);
  const [saved, setSaved] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(data?.settings);
  const empty = draft?.enabled && draft.members.length === 0;
  const body = { color: c.foregroundMuted, fontSize: 13, lineHeight: 19 };
  const heading = { color: c.foreground, fontSize: 15, fontWeight: "600" } as const;
  const switchColors = (active: boolean) => ({
    trackColor: { false: c.border, true: c.accent },
    thumbColor: active ? c.accentForeground : c.foreground,
    ...(Platform.OS === "web" && { activeThumbColor: c.accentForeground }),
  });

  useEffect(() => {
    let active = true;
    setBusy(true);
    setError("");
    setSaved(false);
    void invoke({ op: "read", workspaceId, projectId }).then(result => {
      if (!active) return;
      setData(result);
      setDraft(result.settings);
      setConflict(false);
    }).catch(() => { if (active) setError("Could not load the project team. Try again."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [invoke, workspaceId, projectId, reload]);

  async function save() {
    if (!data || !draft || busy || conflict) return;
    setBusy(true);
    setError("");
    try {
      const result = await invoke({ op: "save", workspaceId, projectId, revision: data.revision, settings: draft });
      if (result.conflict) setConflict(true);
      else { setData(result); setDraft(result.settings); setSaved(true); }
    } catch {
      setError("Could not save. Your changes are still here. Try again.");
    } finally { setBusy(false); }
  }

  return <View style={{ flex: 1, backgroundColor: c.surface0 }}>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 14 }}
      keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={heading}>{name}</Text>
      <Text style={body}>Give any agent in this project a goal. It can ask specialists to investigate or review, then make changes and report back in your chat.</Text>
      {busy && !draft && <Text style={body}>Loading project team…</Text>}
      {draft && data && <>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <Text style={{ ...heading, flexShrink: 1 }}>Automatic delegation</Text>
          <Switch accessibilityLabel="Automatic delegation" {...switchColors(draft.enabled)}
            value={draft.enabled} disabled={busy}
            onValueChange={enabled => setDraft({ ...draft, enabled })} />
        </View>
        <Text style={body}>Applies to new or reloaded chats. Each specialist’s provider receives its task, role and project brief. Private bot memory stays separate.</Text>
        <Text style={heading}>Project brief</Text>
        <TextInput accessibilityLabel="Project brief" multiline maxLength={briefLimit} editable={!busy}
          value={draft.brief} onChangeText={brief => setDraft({ ...draft, brief })}
          placeholder="What should everyone know about this project?" placeholderTextColor={c.foregroundMuted}
          style={{ ...body, color: c.foreground, backgroundColor: c.surface1, borderColor: c.border,
            borderWidth: 1, borderRadius: 8, padding: 10, minHeight: 80, textAlignVertical: "top" }} />
        <Text accessibilityRole="header" style={heading}>Specialists</Text>
        {data.bots.map(bot => {
          const member = draft.members.find(item => item.id === bot.id);
          return <View key={bot.id} style={{ backgroundColor: c.surface1, padding: 12, borderRadius: 10, gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Portrait bot={bot} size={32} />
              <Text style={{ ...heading, flex: 1 }}>{bot.name}</Text>
              <Switch accessibilityLabel={`Include ${bot.name}`} {...switchColors(!!member)}
                value={!!member} disabled={busy || (!member && draft.members.length >= 50)}
                onValueChange={selected => setDraft({ ...draft, members: selected
                  ? [...draft.members, { id: bot.id, preferred: false }] : draft.members.filter(item => item.id !== bot.id) })} />
            </View>
            <Text style={body}>{bot.delegationNote}</Text>
            <Text style={body}>{bot.model}{bot.completed + bot.failed > 0 ? ` · ${bot.completed} completed · ${bot.failed} failed` : ""}</Text>
            {!!member && <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ ...body, flexShrink: 1 }}>Prefer for matching work</Text>
              <Switch accessibilityLabel={`Prefer ${bot.name}`} {...switchColors(member.preferred)}
                value={member.preferred} disabled={busy}
                onValueChange={preferred => setDraft({ ...draft, members: draft.members.map(item =>
                  item.id === bot.id ? { ...item, preferred } : item) })} />
            </View>}
          </View>;
        })}
        <Text style={body}>To add a bot, give it a unique name and a delegation note in Assistants.</Text>
      </>}
    </ScrollView>
    <View style={{ padding: 14, borderTopColor: c.border, borderTopWidth: 1, gap: 8 }}>
      {!!error && <Text accessibilityRole="alert" style={{ ...body, color: c.statusDanger }}>{error}</Text>}
      {conflict && <Text accessibilityRole="alert" style={{ ...body, color: c.statusWarning }}>The team changed elsewhere. Reload to discard your draft and see the latest settings.</Text>}
      {empty && <Text accessibilityRole="alert" style={{ ...body, color: c.statusWarning }}>Include at least one specialist.</Text>}
      {saved && !changed && <Text accessibilityLiveRegion="polite" style={{ ...body, color: c.statusSuccess }}>
        {draft?.enabled ? "Saved. Start a new chat or reload to use the team." : "Saved. Automatic delegation is off."}
      </Text>}
      {conflict || !draft ? <Button theme={theme} label="Reload" disabled={busy} onPress={() => setReload(value => value + 1)} /> :
        <Button theme={theme} label="Save team" primary disabled={busy || !changed || empty} onPress={() => { void save(); }} />}
    </View>
  </View>;
}
