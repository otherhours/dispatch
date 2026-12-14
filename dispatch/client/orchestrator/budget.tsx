import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { budgetAgeMs, readBudget, type BudgetFields } from "../../shared/orchestrator/budget";
import { providers, type Provider } from "../../shared/orchestrator/routing";

const names = { codex: "Codex", antigravity: "Antigravity" };
const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export function useBudget(
  c: PluginScreenProps["theme"]["colors"],
  edit: (change: () => void) => void,
  codexOnly: boolean,
  active = true,
) {
  const [fields, setFields] = useState<BudgetFields | null>(null);
  const { errors, expiresAt, limits, invalid } = readBudget(fields ?? {}, codexOnly, Date.now());
  const title = fields ? "Remove budget" : "Add budget";
  const muted = { color: c.foregroundMuted, fontSize: 13, lineHeight: 19 };

  function update(provider: Provider, value: string) {
    const entry = { value, enteredAt: Date.now() };
    edit(() => setFields(previous => ({ ...previous, [provider]: entry })));
  }

  // Remove any displayed or pending lineup when the earliest input expires.
  // Recheck on user actions too, since a suspended app can delay its timers.
  function invalidate() { edit(() => setFields(previous => previous && { ...previous })); }
  useEffect(() => {
    if (!active || expiresAt === undefined) return;
    const timer = setTimeout(invalidate, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [active, expiresAt, edit]);

  function ready() {
    if (!readBudget(fields ?? {}, codexOnly, Date.now()).invalid) return true;
    invalidate();
    return false;
  }

  const controls = (
    <View style={{ gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: !!fields }}
        onPress={() => edit(() => setFields(fields ? null : {}))}
        style={({ pressed }) => ({
          alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 9, justifyContent: "center",
          backgroundColor: c.surface2, minHeight: 39, borderRadius: 9, opacity: pressed ? 0.55 : 1,
        })}>
        <Text style={{ fontWeight: "600", color: c.foreground, fontSize: 13 }}>{title}</Text>
      </Pressable>
      {fields && <>
        <Text style={muted}>
          Enter the lowest remaining percentage across your active subscription windows. Leave unknowns blank.
          Preview shares these numbers and entry times with this host for routing.
        </Text>
        {providers.filter(provider => !codexOnly || provider === "codex").map(provider => {
          const field = fields[provider];
          const label = names[provider] + " remaining (%)";
          return (
            <View key={provider} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <Text style={{ color: c.foreground, fontSize: 13 }}>{label}</Text>
                <TextInput accessibilityLabel={label} keyboardType="number-pad" maxLength={4}
                  placeholder="Unknown" placeholderTextColor={c.foregroundMuted} value={field?.value ?? ""}
                  onChangeText={value => update(provider, value)}
                  style={{ width: 92, backgroundColor: c.surface0, color: c.foreground, fontSize: 13,
                    borderRadius: 9, padding: 10, minHeight: 39 }} />
              </View>
              {errors[provider] ? <Text style={{ ...muted, color: c.statusWarning }}>{errors[provider]}</Text>
                : field?.value && <Text style={muted}>
                  Entered at {time(field.enteredAt)} · Expires at {time(field.enteredAt + budgetAgeMs)}
                </Text>}
            </View>
          );
        })}
        <Text style={muted}>Readings expire after 15 minutes. At 10% or less, unpinned roles may switch providers. Zero blocks even a pinned model.</Text>
      </>}
    </View>
  );
  return { controls, limits, invalid, ready };
}
