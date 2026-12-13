import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { OfficeModel } from "../shared/model.js";
import type { StripCard } from "./attention-strip.js";
import type { OfficeState } from "./use-office.js";
import { SECTIONS, shirt, squadNumbers, teamSheet, type Player, type Section } from "./matchday.js";
import { OfficeModal as Modal } from "./office-modal.js";
import type { TaskAttentionRow } from "./task-attention.js";
import { Text } from "./text.js";
import { useT } from "./ui-language.js";

const ink = "#0D1916";
const gold = "#F0CB78";
const cream = "#F5F3E9";
const muted = "#B5C9BE";
const chalk = "#447761";

const styles = StyleSheet.create({
  sheet: { backgroundColor: ink, borderRadius: 14, overflow: "hidden", paddingBottom: 6 },
  pitch: {
    padding: 10,
    gap: 10,
    backgroundColor: "#154B37",
    borderTopColor: gold,
    borderTopWidth: 3,
  },
  halfway: {
    position: "absolute",
    left: "50%",
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: chalk,
  },
  circle: {
    position: "absolute",
    left: "50%",
    marginLeft: -32,
    top: -10,
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: chalk,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 4,
  },
  title: { color: cream, fontSize: 18, fontWeight: "800", flexShrink: 1 },
  live: { color: gold, fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
  score: { flexDirection: "row", gap: 4, flexWrap: "wrap" },
  filter: {
    minWidth: 50,
    flexGrow: 1,
    flexBasis: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: "#103427",
    minHeight: 58,
    paddingVertical: 6,
  },
  selected: { backgroundColor: gold },
  count: { color: cream, fontSize: 22, fontWeight: "800", fontVariant: ["tabular-nums"] },
  key: { color: muted, fontSize: 12, fontWeight: "600", textAlign: "center" },
  selectedText: { color: ink },
  hint: { fontSize: 12, lineHeight: 17, color: muted, marginVertical: 10, marginHorizontal: 14 },
  row: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    minHeight: 62,
    borderTopWidth: 1,
    borderTopColor: "#294238",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  hover: { backgroundColor: "#1D392E" },
  kit: {
    backgroundColor: "#226044",
    minWidth: 32,
    minHeight: 38,
    marginHorizontal: 6,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingTop: 5,
    justifyContent: "center",
    alignItems: "center",
  },
  actionKit: { backgroundColor: gold },
  benchKit: { backgroundColor: "#364A43" },
  sleeve: {
    position: "absolute",
    left: -6,
    right: -6,
    top: 0,
    height: 13,
    backgroundColor: "#226044",
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    borderLeftWidth: 3,
    borderRightWidth: 3,
    borderColor: "#3DDC84",
  },
  goldTrim: { borderColor: "#BD8C34" },
  greyTrim: { borderColor: "#739084" },
  collar: {
    position: "absolute",
    top: 0,
    width: 12,
    height: 5,
    backgroundColor: ink,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  number: { color: cream, fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  info: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: cream, fontWeight: "700", fontSize: 14, lineHeight: 19 },
  text: { color: muted, fontSize: 13, lineHeight: 18 },
  action: { color: gold, fontWeight: "600" },
});

const kits = {
  Action: [styles.kit, styles.actionKit],
  "In play": styles.kit,
  Bench: [styles.kit, styles.benchKit],
};
const sleeves = {
  Action: [styles.sleeve, styles.actionKit, styles.goldTrim],
  "In play": styles.sleeve,
  Bench: [styles.sleeve, styles.benchKit, styles.greyTrim],
};
const activeFilter = [styles.filter, styles.selected];
const activeCount = [styles.count, styles.selectedText];
const activeKey = [styles.key, styles.selectedText];
const activeNumber = [styles.number, styles.selectedText];
const activeText = [styles.text, styles.action];
const highlight = [styles.row, styles.hover];

interface FilterProps {
  section: Section;
  selected: boolean;
  count: number;
  choose(section: Section): void;
}

function Filter({ section, selected, count, choose }: FilterProps) {
  const press = useCallback(() => choose(section), [choose, section]);
  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t(section)}, ${count}`}
      aria-pressed={selected}
      onPress={press}
      style={selected ? activeFilter : styles.filter}
    >
      <Text style={selected ? activeCount : styles.count}>{count}</Text>
      <Text style={selected ? activeKey : styles.key}>{section}</Text>
    </Pressable>
  );
}

interface PlayerProps {
  player: Player;
  onOpenSession(id: string): void;
}

function PlayerRow({ player, onOpenSession }: PlayerProps) {
  const { id, name, number, status, detail, group } = player;
  const press = useCallback(() => onOpenSession(id), [id, onOpenSession]);
  const [hovered, setHovered] = useState(false);
  const enter = useCallback(() => setHovered(true), []);
  const leave = useCallback(() => setHovered(false), []);
  const action = group === "Action";
  const t = useT();
  const label = [`${t("Open session")} #${shirt(number)}`, t(name), detail, t(status)]
    .filter(Boolean)
    .join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={press}
      onHoverIn={enter}
      onHoverOut={leave}
      onPressIn={enter}
      onPressOut={leave}
      style={hovered ? highlight : styles.row}
    >
      <View style={kits[group]}>
        <View style={sleeves[group]} aria-hidden />
        <View style={styles.collar} aria-hidden />
        <Text style={action ? activeNumber : styles.number}>{shirt(number)}</Text>
      </View>
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        {detail ? (
          <Text style={styles.text} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
        <Text style={action ? activeText : styles.text}>{status}</Text>
      </View>
      <Icon name="ChevronRight" size={16} color={action ? gold : muted} />
    </Pressable>
  );
}

export function useMatchday(office: OfficeState, model: OfficeModel, live: boolean) {
  const ready = live && office.loaded && office.subscription.status === "live" && !model.replayed;
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  // Never reopen onto another host, a replay, or a stale snapshot after reconnecting.
  if (open && !ready) setOpen(false);
  const entry = useMemo((): StripCard | null => {
    const n = model.agents.size;
    if (!ready || n === 0) return null;
    const text = n === 1 ? "Team sheet · 1 agent" : `Team sheet · ${n} agents`;
    return { title: "Matchday", note: { text, tone: "muted" }, onOpen: () => setOpen(true) };
  }, [ready, model.agents.size]);
  return { open: ready && open, close, entry };
}

interface TeamSheetProps {
  model: OfficeModel;
  tasks: readonly TaskAttentionRow[];
  streamer: boolean;
  onOpenSession(id: string): void;
}

interface MatchdayProps extends TeamSheetProps {
  open: boolean;
  onClose(): void;
}

export function MatchdayCard({ open, onClose, ...props }: MatchdayProps) {
  const change = useCallback(
    (next: boolean) => {
      if (!next) onClose();
    },
    [onClose],
  );
  return (
    <Modal title="Matchday" open={open} onOpenChange={change}>
      {open ? <TeamSheet {...props} /> : null}
    </Modal>
  );
}

const empty: Record<Section, string> = {
  Squad: "No agents at their desks.",
  Action: "No requests, blocked tasks, stalls or errors.",
  "In play": "No agents in play.",
  Bench: "No agents on the bench.",
};

/** Mounted only while the live host's sheet is open. Shirt numbers never leave this view. */
function TeamSheet({ model, tasks, streamer, onOpenSession }: TeamSheetProps) {
  const [section, choose] = useState<Section>("Squad");
  const [prior, remember] = useState(() => squadNumbers(model, new Map()));
  const numbers = squadNumbers(model, prior);
  if (prior !== numbers) remember(numbers);
  const [now, setNow] = useState(() => Date.now());
  const waiting = model.attention.some((entry) => entry.reason === "permission");
  useEffect(() => {
    if (!waiting) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [waiting]);
  const { counts, players } = useMemo(
    () => teamSheet(model, tasks, numbers, streamer, now),
    [model, tasks, numbers, streamer, now],
  );
  const visible =
    section === "Squad" ? players : players.filter((player) => player.group === section);
  return (
    <Modal.Content>
      <View style={styles.sheet}>
        <View style={styles.pitch}>
          <View style={styles.halfway} aria-hidden pointerEvents="none" />
          <View style={styles.circle} aria-hidden pointerEvents="none" />
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>
              Team sheet
            </Text>
            <Text style={styles.live}>● LIVE</Text>
          </View>
          <View style={styles.score}>
            {SECTIONS.map((key) => (
              <Filter
                key={key}
                section={key}
                count={counts[key]}
                selected={key === section}
                choose={choose}
              />
            ))}
          </View>
        </View>
        <Text style={styles.hint}>
          {streamer
            ? "Names hidden. Opening a session shows its contents."
            : "Choose an agent to open its session."}
        </Text>
        {visible.length === 0 ? <Text style={styles.hint}>{empty[section]}</Text> : null}
        {visible.map((player) => (
          <PlayerRow key={player.id} player={player} onOpenSession={onOpenSession} />
        ))}
      </View>
    </Modal.Content>
  );
}
