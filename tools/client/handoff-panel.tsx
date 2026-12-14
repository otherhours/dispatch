import { useAgent, useWorkspace, type PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { fields, handoff, noteLimit, snapshot, titleSuggestion, type Notes, type Snapshot } from "./handoff";

type Colors = PluginAgentPanelProps["theme"]["colors"];
type Capture = "live" | "armed" | { at: string; facts: Snapshot };

function Button({ c, label, onPress, primary = false }: {
  c: Colors; label: string; onPress: () => void; primary?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: primary ? c.accent : c.surface2, opacity: pressed ? 0.65 : 1,
        alignSelf: "flex-start", paddingHorizontal: 13, paddingVertical: 10, borderRadius: 9,
      })}>
      <Text style={{ color: primary ? c.accentForeground : c.foreground, fontWeight: "600", fontSize: 13 }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function HandoffPanel({ params, host, theme, workspaceId }: PluginAgentPanelProps) {
  const agent = useAgent(params.agentId);
  const workspace = useWorkspace(workspaceId);
  const c = theme.colors;
  if (!agent || agent.background || agent.status === "closed" || agent.id !== params.agentId ||
      !workspace || workspace.background || workspace.id !== workspaceId || agent.workspaceId !== workspaceId ||
      agent.hostId !== host.id || workspace.hostId !== host.id) {
    return <Text style={{ color: c.foregroundMuted, padding: 16 }}>Open an available agent to prepare a handoff.</Text>;
  }
  // Discard the previous panel's notes and checkpoint if Paseo reuses its tab.
  return <Draft key={JSON.stringify([host.id, workspaceId, agent.id])} c={c}
    live={snapshot(agent, workspace)} readTitle={() => titleSuggestion(agent.title)} />;
}

function Draft({ c, live, readTitle }: { c: Colors; live: Snapshot; readTitle: () => string | undefined }) {
  const toast = useToast();
  const [notes, setNotes] = useState<Notes>({});
  const [capture, setCapture] = useState<Capture>("live");
  const captured = typeof capture === "object" ? capture : undefined;
  const facts = captured?.facts ?? live;
  const preview = handoff(facts, notes, captured?.at);
  const body = { fontSize: 13, lineHeight: 19, color: c.foregroundMuted };
  const header = { fontSize: 16, color: c.foreground, fontWeight: "600" } as const;
  const row = { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 } as const;

  // Keep only the first observed pause. Never write a clipboard, composer,
  // metadata or tab state when an agent changes status.
  useEffect(() => {
    if (capture === "armed" && !live.active) setCapture({ at: new Date().toISOString(), facts: live });
  }, [capture, live]);

  function importTitle() {
    const objective = readTitle();
    if (!objective) return toast.error("No suitable short title. Enter the objective yourself.");
    setNotes(previous => previous.objective ? previous : { ...previous, objective });
  }

  async function copy() {
    try {
      await copyText(preview);
      toast.show("Handoff copied. Review before sending.");
    } catch {
      toast.error("Clipboard unavailable. Select the text in the preview to copy it.");
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.surface0 }} contentContainerStyle={{ padding: 16, gap: 14 }}
      keyboardShouldPersistTaps="handled">
      <View style={{ backgroundColor: c.surface1, borderRadius: 12, padding: 14, gap: 6 }}>
        <View style={{ ...row, justifyContent: "space-between" }}>
          <Text accessibilityRole="header" style={header}>{captured ? "Captured" : "Live"} · {facts.label}</Text>
          {capture === "live" && live.active &&
            <Button c={c} label="Capture next pause" onPress={() => setCapture("armed")} />}
          {capture === "armed" && <Button c={c} label="Cancel capture" onPress={() => setCapture("live")} />}
          {captured && <Button c={c} label="Use live status" onPress={() => setCapture("live")} />}
        </View>
        {!!facts.source && <Text style={body}>{facts.source}</Text>}
        <Text style={body}>{facts.changes}</Text>
        {!!facts.background && <Text style={{ ...body, color: c.statusWarning }}>{facts.background}</Text>}
        {capture === "armed" && <Text style={body}>Keep this panel open to capture the first pause or turn end.</Text>}
        {captured && <Text style={body}>Snapshot frozen. Current status · {live.label}</Text>}
      </View>
      <View style={row}>
        <Text accessibilityRole="header" style={header}>Handoff notes</Text>
        {!notes.objective && <Button c={c} label="Use session title" onPress={importTitle} />}
      </View>
      <View style={{ ...row, alignItems: "stretch", gap: 12 }}>
        {fields.map(([key, label, hint]) => (
          <View key={key} style={{ flexGrow: 1, flexBasis: 245, minWidth: 0, gap: 4 }}>
            <Text style={{ ...body, color: c.foreground, fontWeight: "600" }}>{label}</Text>
            <TextInput multiline accessibilityLabel={label} placeholder={hint} placeholderTextColor={c.foregroundMuted}
              maxLength={noteLimit} value={notes[key] ?? ""} autoCorrect={false}
              onChangeText={value => setNotes(previous => ({ ...previous, [key]: value.slice(0, noteLimit) }))}
              style={{ ...body, color: c.foreground, padding: 10, borderColor: c.border, borderWidth: 1,
                backgroundColor: c.surface1, borderRadius: 8, minHeight: 60, textAlignVertical: "top" }} />
          </View>
        ))}
      </View>
      <Text accessibilityRole="header" style={header}>Preview</Text>
      <Text selectable style={{ ...body, color: c.foreground, padding: 14, backgroundColor: c.surface1, borderRadius: 10 }}>
        {preview}
      </Text>
      <Text style={body}>Remove sensitive details before copying. Notes last only while this panel is open.</Text>
      <Button c={c} label="Copy handoff" primary onPress={copy} />
    </ScrollView>
  );
}
