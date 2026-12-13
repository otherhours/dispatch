// The dashboard's sidebar: its pages, the restyle switch and the update card.
import type { PluginTheme } from "@getpaseo/plugin";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import type { MessageKey } from "../../shared/i18n";
import type { Prefs } from "../../shared/timeline";
import { useT } from "../i18n";
import { Icon } from "../icons";
import { APP_ICON } from "../mark";
import { alpha, hairColor, PMONO, ruleColor, useStyles } from "../views";
import { canSetAppTheme } from "../web";
import { Segmented, SQUIRCLE_CARD, Switch } from "./controls";

export type Page = "theme" | "messages" | "steps" | "rich" | "html";

type PageGroup = "APPEARANCE" | "CHAT";
const GROUP_LABELS: Record<PageGroup, MessageKey> = { APPEARANCE: "nav.group.appearance", CHAT: "nav.group.chat" };
const GROUPS: PageGroup[] = ["APPEARANCE", "CHAT"];

const ALL_PAGES: Array<{ id: Page; icon: string; label: MessageKey; group: PageGroup; badge?: MessageKey }> = [
  { id: "theme", icon: "Palette", label: "nav.page.theme", group: "APPEARANCE" },
  { id: "messages", icon: "MessageSquareText", label: "nav.page.messages", group: "CHAT" },
  { id: "steps", icon: "ListTree", label: "nav.page.steps", group: "CHAT" },
  { id: "rich", icon: "Type", label: "nav.page.rich", group: "CHAT" },
  { id: "html", icon: "AppWindow", label: "nav.page.html", group: "CHAT", badge: "nav.badge.experimental" },
];
// Rich text only styles Paseo's own markdown, which native apps draw without a DOM to restyle.
export const PAGES = ALL_PAGES.filter((p) => canSetAppTheme || p.id !== "rich");

/** The switch for restyling Paseo's own items; it gates Rich text and the loaders, so it sits outside any one page. */
export function RestyleCard({ theme, prefs, onChange }: { theme: PluginTheme; prefs: Prefs; onChange(p: Prefs): void }) {
  const s = useStyles(theme);
  const c = theme.colors;
  const t = useT();
  return (
    <View {...SQUIRCLE_CARD} style={{ gap: 6, padding: 10, borderRadius: 10, backgroundColor: c.surface1, borderWidth: StyleSheet.hairlineWidth, borderColor: ruleColor(c) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name="Paintbrush" size={14} color={c.foregroundMuted} />
        <Text style={[s.verb, { flex: 1, fontSize: 13 }]}>{t("nav.restyle.title")}</Text>
        <Switch theme={theme} label={t("nav.restyle.title")} value={prefs.nativeStyle === "design"} onChange={(on) => onChange({ ...prefs, nativeStyle: on ? "design" : "paseo" })} />
      </View>
      <Text style={[s.small, { fontSize: 12 }]}>{t("nav.restyle.hint")}</Text>
      {/* The window chrome is part of the restyle, so its choice shows only while the restyle is on. */}
      {prefs.nativeStyle === "design" ? (
        <View style={{ gap: 6, marginTop: 4 }}>
          <Text style={[s.small, { fontSize: 12 }]}>{t("nav.restyle.window")}</Text>
          <Segmented
            theme={theme}
            value={prefs.windowStyle}
            onChange={(windowStyle) => onChange({ ...prefs, windowStyle })}
            options={[
              ["paseo", "", t("nav.restyle.window.paseo"), true],
              ["flat", "", t("nav.restyle.window.flat")],
              ["floating", "", t("nav.restyle.window.floating")],
            ]}
          />
        </View>
      ) : null}
    </View>
  );
}

export function InnerNav({ theme, host, page, prefs, onSelect, onPrefs }: { theme: PluginTheme; host: string; page: Page; prefs: Prefs; onSelect(p: Page): void; onPrefs(p: Prefs): void }) {
  const s = useStyles(theme);
  const c = theme.colors;
  const t = useT();
  const item = ({ id, icon, label, badge }: (typeof PAGES)[number]) => {
    const active = id === page;
    return (
      <Pressable
        key={id}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPress={() => onSelect(id)}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 8,
          paddingVertical: 8,
          borderRadius: 6,
          backgroundColor: active ? c.surface2 : pressed ? c.surface1 : undefined,
        })}
      >
        <Icon name={icon} size={16} color={active ? c.foreground : c.foregroundMuted} />
        <Text style={[s.target, { color: active ? c.foreground : c.foregroundMuted, flex: 1 }]}>{t(label)}</Text>
        {/* The full tag would wrap the label in this column; the page's own header spells it out. */}
        {badge ? <Icon name="FlaskConical" size={14} color={c.statusWarning} /> : null}
      </Pressable>
    );
  };
  return (
    <View style={{ width: 248, paddingHorizontal: 12, paddingVertical: 20, gap: 24, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: hairColor(c) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 8 }}>
        {Platform.OS === "web" ? (
          <Image source={{ uri: APP_ICON }} style={{ width: 24, height: 24 }} />
        ) : (
          <View style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
            <Icon name="Sparkles" size={14} color={c.accentForeground} />
          </View>
        )}
        <View>
          <Text style={[s.title, { fontSize: 14 }]}>Chat Polish</Text>
          <Text style={[s.small, { fontSize: 11 }]}>{t("nav.plugin.label")}</Text>
        </View>
      </View>
      {GROUPS.map((group) => (
        <View key={group} style={{ gap: 2 }}>
          <Text style={[s.label, { paddingHorizontal: 8, marginBottom: 2 }]}>{t(GROUP_LABELS[group])}</Text>
          {PAGES.filter((p) => p.group === group).map(item)}
        </View>
      ))}
      <View style={{ flex: 1 }} />
      {canSetAppTheme ? <RestyleCard theme={theme} prefs={prefs} onChange={onPrefs} /> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.statusSuccess }} />
        <Text style={[s.small, { fontSize: 11 }]} numberOfLines={1}>
          {t("nav.plugin.active", { host })}
        </Text>
      </View>
    </View>
  );
}
