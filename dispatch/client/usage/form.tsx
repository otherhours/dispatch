import { useRpc, type PluginScreenProps } from "@getpaseo/plugin/client";
import { copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View, type TextStyle, type ViewStyle } from "react-native";
import {
  exportEvidence, formChangeRpc, formGetRpc, modelId, modelProvider, OUTCOMES,
  PROVIDERS, ROLES, sampleSize, summarize, type Change, type Provider, type Result, type Role,
} from "../../shared/usage/form";
import { usageFormModelsRpc, type UsageModelItem } from "../../shared/usage/usage";
import { formatTokens, formatUsd } from "./format";
import { recordDraft, type RecordDraft } from "./form-route";
import { useI18n } from "./i18n";

const providerNames: Record<Provider, string> = {
  codex: "Codex", antigravity: "Antigravity", claude: "Claude Code",
  opencode: "OpenCode", pi: "Pi", codebuddy: "Codebuddy",
};
type Props = PluginScreenProps & { onBack?: () => void };
type ButtonProps = {
  title: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  danger?: boolean;
  label?: string;
};
type Mode = "compare" | "record" | "export" | "history";

export function FormScreen(props: Props) {
  // A draft and its selection never move between connected daemons.
  const draft = props.onBack ? null : recordDraft(props.params);
  return <FormContent key={JSON.stringify([props.host.id, draft])} {...props} draft={draft} />;
}

function FormContent({ theme, host, layout, onBack, draft }: Props & { draft: RecordDraft | null }) {
  const { locale } = useI18n();
  const en = locale === "en";
  const colors = theme.colors;
  const toast = useToast();
  const client = useQueryClient();
  const get = useRpc(formGetRpc);
  const change = useRpc(formChangeRpc);
  const getModels = useRpc(usageFormModelsRpc);
  const key = ["agent-usage-form", host.id] as const;
  const query = useQuery({ queryKey: key, queryFn: () => get({}), refetchInterval: 60_000, retry: false });
  const form = query.data;
  const [mode, setMode] = useState<Mode>(draft ? "record" : "compare");
  const [filter, setFilter] = useState<Role | null>(null);
  const [limit, setLimit] = useState(6);
  const [provider, setProvider] = useState<Provider | undefined>(draft?.provider);
  const [model, setModel] = useState(draft?.model ?? "");
  const [role, setRole] = useState<Role | null>(null);
  const [outcome, setOutcome] = useState<Result["outcome"] | null>(null);
  const [confirm, setConfirm] = useState<Exclude<Change, { action: "record" }> | null>(null);
  const [reviewRevision, setReviewRevision] = useState<string>();
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const showModelUsage = mode === "record" || (mode === "compare" && !!form?.ratings.length);
  const modelQuery = useQuery({
    queryKey: [...key, "local-models"],
    enabled: showModelUsage,
    queryFn: () => getModels({}),
    refetchInterval: query => query.state.data?.scanning ? 5_000 : 60_000,
    staleTime: 30_000, retry: false,
  });
  const models = modelQuery.data?.models ?? [];
  const recentModels = models.filter(item => modelProvider(item.agent) === provider);
  function usageContext(source: Provider, id: string) {
    const selected = models.find(item => modelProvider(item.agent) === source && item.model === id);
    if (!selected || modelQuery.isError || modelQuery.data?.scanning) return null;
    const sourceLabels: Record<UsageModelItem["costSource"], string> = {
      reported: en ? "reported" : "报告",
      estimated: en ? "estimated" : "估算",
      mixed: en ? "reported + estimated" : "报告和估算",
      unpriced: "",
    };
    const label = sourceLabels[selected.costSource];
    return (
      <Text style={fine}>
        {en ? "Whole model on this host, 30 days" : "此主机近 30 天模型总用量"} · {formatTokens(selected.totalTokens)} tokens
        {label && selected.costUsd > 0 ? ` · ${formatUsd(selected.costUsd)} ${label}` : ""}
      </Text>
    );
  }
  const validId = modelId.safeParse(model.trim()).success;
  const names = {
    firstPass: en ? "First pass" : "一次通过",
    reworked: en ? "Reworked" : "返工后通过",
    failed: en ? "Failed" : "未通过",
  };
  const tones = { firstPass: colors.statusSuccess, reworked: colors.statusWarning, failed: colors.statusDanger };
  const row: ViewStyle = { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 };
  const card: ViewStyle = { backgroundColor: colors.surface1, borderRadius: 12, padding: layout.compact ? 12 : 16, gap: 12 };
  const heading: TextStyle = { color: colors.foreground, fontWeight: "600", fontSize: 15 };
  const fine: TextStyle = { color: colors.foregroundMuted, fontSize: 12, lineHeight: 18 };
  const body: TextStyle = { color: colors.foreground, fontSize: 13, lineHeight: 19 };
  const button = ({ title, onPress, active, disabled, danger, label }: ButtonProps) => (
    <Pressable key={title} accessibilityRole="button" accessibilityLabel={label ?? title}
      accessibilityState={{ selected: active, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: active ? colors.accent : colors.surface2, paddingVertical: 8, paddingHorizontal: 11,
        borderRadius: 8, maxWidth: "100%", opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
      })}>
      <Text style={{ color: active ? colors.accentForeground : danger ? colors.statusDanger : colors.foreground, fontSize: 13, fontWeight: "500" }}>
        {title}
      </Text>
    </Pressable>
  );

  function switchTo(next: Mode) {
    setConfirm(null);
    setReviewRevision(next === "export" ? form?.revision : undefined);
    setLimit(6);
    setMode(next);
  }

  async function submit(request: Change) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    try {
      await client.cancelQueries({ queryKey: key, exact: true });
      const response = await change(request);
      client.setQueryData(key, response.form);
      setConfirm(null);
      if (!response.saved) {
        toast.error(en ? "Ratings changed. Check the updated list before retrying." : "记录已变化。请先检查更新后的列表。");
        return;
      }
      if (request.action === "record") {
        setFilter(request.result.role);
        setOutcome(null);
        switchTo("compare");
        toast.show(en ? "Result saved" : "已保存结果");
      } else if (request.action === "clear") {
        setFilter(null);
        switchTo("compare");
      }
    } catch {
      toast.error(en ? "Save not confirmed. Refresh and check History before retrying." : "未确认保存。请刷新并检查历史记录。");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  const summaries = useMemo(() => form ? summarize(form.ratings, form.now) : [], [form]);
  const activeRole = summaries.some(item => item.role === filter) ? filter : null;
  const rows = summaries.filter(item => !activeRole || item.role === activeRole);
  const total = rows.reduce((count, item) => count + sampleSize(item), 0);
  // Never silently substitute new ratings while someone is reviewing the clipboard payload.
  const reviewChanged = mode === "export" && reviewRevision !== form?.revision;
  const evidence = mode === "export" && form && !reviewChanged && !query.isError ? exportEvidence(form.ratings, form.now) : null;
  const controls: [Mode, string][] = [
    ["compare", en ? "Compare" : "对比"], ["record", en ? "Record result" : "记录结果"],
    ["history", en ? "History" : "历史"], ["export", en ? "Export" : "导出"],
  ];
  const confirmation = confirm ? (
    <View style={row}>
      <Text style={body}>{confirm.action === "clear" ? (en ? "Clear all ratings on this host?" : "清空此主机所有评分？") : (en ? "Remove this result?" : "删除此结果？")}</Text>
      {button({ title: en ? "Confirm" : "确认", danger: true, disabled: saving, onPress: () => void submit(confirm) })}
      {button({ title: en ? "Cancel" : "取消", disabled: saving, onPress: () => setConfirm(null) })}
    </View>
  ) : null;
  const showMore = button({ title: en ? "Show more" : "显示更多", onPress: () => setLimit(limit + 12) });

  return (
    <ScrollView key={mode} style={{ flex: 1, backgroundColor: colors.surface0 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{
      alignSelf: "center", width: "100%", maxWidth: 880, gap: 14, padding: layout.compact ? 12 : 20, paddingBottom: 50,
    }}>
      <View style={[row, { justifyContent: "space-between" }]}>
        {onBack ? button({ title: en ? "‹ Usage" : "‹ 用量", onPress: onBack }) : null}
        <Text style={{ ...heading, fontSize: 20 }}>{en ? "Model form" : "模型表现"}</Text>
        {button({ title: en ? "Refresh" : "刷新", disabled: query.isFetching || saving, onPress: () => { void query.refetch(); if (showModelUsage) void modelQuery.refetch(); } })}
      </View>
      <Text style={fine}>{host.label} · {en ? "Manual ratings · Latest 1,000 tasks over 90 days" : "手动评分 · 最近 90 天内的最新 1,000 项任务"}</Text>
      <Text style={fine}>{en ? "Anyone with Agent Usage access on this host can read and change these ratings." : "此主机上能使用 Agent Usage 的其他人也能查看和修改这些评分。"}</Text>
      {query.isError ? <Text style={{ ...body, color: colors.statusDanger }}>{en ? "Could not load ratings. Refresh to retry." : "无法读取评分。请刷新重试。"}</Text> : null}
      {!form && !query.isError ? <Text style={fine}>{en ? "Loading ratings…" : "正在加载评分…"}</Text> : null}
      {form ? <View style={row}>{controls.map(([id, title]) => button({ title, active: mode === id, disabled: saving, onPress: () => switchTo(id) }))}</View> : null}

      {form && mode === "compare" ? (
        <View style={card}>
          <Text style={heading}>{en ? "Outcomes by role" : "按角色查看结果"}</Text>
          {summaries.length ? <>
            <View style={row}>
              {button({ title: en ? "All roles" : "所有角色", active: !activeRole, onPress: () => { setFilter(null); setLimit(6); } })}
              {ROLES.filter(value => summaries.some(item => item.role === value)).map(value =>
                button({ title: value, active: activeRole === value, onPress: () => { setFilter(value); setLimit(6); } }))}
            </View>
            <Text style={fine}>{en
              ? `${total} rated · Sorted by sample size. Accepted includes reworked tasks.`
              : `共 ${total} 项评分 · 按样本数量排序。通过率包含返工后通过的任务。`}</Text>
            {rows.slice(0, limit).map(item => {
              const size = sampleSize(item);
              const firstPass = Math.round(1000 * item.firstPass / size) / 10;
              const accepted = Math.round(1000 * (item.firstPass + item.reworked) / size) / 10;
              return (
                <View key={JSON.stringify([item.provider, item.model, item.role])} style={{ gap: 7, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
                  <View style={[row, { justifyContent: "space-between" }]}>
                    <Text selectable style={{ ...heading, flexShrink: 1 }}>{item.model}</Text>
                    <Text style={{ ...heading, fontVariant: ["tabular-nums"] }}>{accepted}% {en ? "accepted" : "通过"}</Text>
                  </View>
                  <Text style={fine}>{providerNames[item.provider]} · {item.role} · {en ? `${size} rated · ${firstPass}% first pass` : `${size} 项 · ${firstPass}% 一次通过`}{size < 5 ? (en ? " · Small sample" : " · 样本较小") : ""}</Text>
                  <View style={{ flexDirection: "row", height: 7, borderRadius: 4, overflow: "hidden" }}>
                    {OUTCOMES.map(key => item[key] ? <View key={key} style={{ flex: item[key], backgroundColor: tones[key] }} /> : null)}
                  </View>
                  <View style={row}>{OUTCOMES.map(key => (
                    <View key={key} style={{ ...row, gap: 4, marginRight: 5 }}>
                      <View style={{ height: 7, width: 7, borderRadius: 4, backgroundColor: tones[key] }} />
                      <Text style={fine}>{names[key]} {item[key]}</Text>
                    </View>
                  ))}</View>
                  {usageContext(item.provider, item.model)}
                </View>
              );
            })}
            {rows.length > limit ? showMore : null}
          </> : <>
            <Text style={body}>{en ? "How did the last task turn out? Record it to start comparing models. No results are inferred from usage." : "上一个任务的结果如何？记录后即可比较模型表现。不会根据用量推断结果。"}</Text>
            <View style={row}>{button({ title: en ? "Record first result" : "记录首个结果", active: true, onPress: () => switchTo("record") })}</View>
          </>}
        </View>
      ) : null}

      {form && mode === "record" ? (
        <View style={card}>
          <Text style={heading}>{en ? "One result per completed task" : "每项完成的任务只记录一次"}</Text>
          <Text style={body}>{en ? "Provider" : "提供商"}</Text>
          <View style={row}>{PROVIDERS.map(value => button({
            title: providerNames[value], active: value === provider, disabled: saving,
            onPress: () => { if (value !== provider) { setProvider(value); setModel(""); } },
          }))}</View>
          {draft && !provider ? <Text style={fine}>{en ? "Provider unavailable. Choose a supported provider to continue." : "无法识别提供商。请选择支持的提供商。"}</Text> : null}
          <Text style={body}>{en ? "Model ID" : "模型 ID"}</Text>
          {recentModels.length ? <View style={row}>{recentModels.slice(0, 5).map(item =>
            button({ title: item.model, active: model === item.model, disabled: saving, onPress: () => setModel(item.model) }))}</View> : null}
          <TextInput accessibilityLabel={en ? "Model ID" : "模型 ID"} autoCapitalize="none" autoCorrect={false}
            placeholder={provider ? (en ? "Enter the exact model ID" : "输入准确的模型 ID") : (en ? "Choose a provider first" : "请先选择提供商")} placeholderTextColor={colors.foregroundMuted}
            value={model} onChangeText={setModel} editable={!!provider && !saving}
            style={{ ...body, padding: 10, borderWidth: 1, borderRadius: 8, borderColor: colors.border, backgroundColor: colors.surface0 }} />
          {model && !validId ? <Text style={{ ...fine, color: colors.statusDanger }}>{en ? "Use an exact model ID up to 160 characters without spaces." : "请填写最多 160 个字符且不含空格的准确模型 ID。"}</Text> : null}
          {provider ? usageContext(provider, model.trim()) : null}
          <Text style={body}>{en ? "Role" : "角色"}</Text>
          <View style={row}>{ROLES.map(value => button({ title: value, active: role === value, disabled: saving, onPress: () => setRole(value) }))}</View>
          <Text style={body}>{en ? "Outcome" : "结果"}</Text>
          <View style={row}>{OUTCOMES.map(value => button({ title: names[value], active: outcome === value, disabled: saving, onPress: () => setOutcome(value) }))}</View>
          <Text style={fine}>{en ? "Reworked means accepted after corrections. Keep private details out of model IDs." : "返工后通过表示修改后才接受。请勿将隐私信息写入模型 ID。"}</Text>
          <View style={row}>{button({
            title: en ? "Save result" : "保存结果", active: true, disabled: saving || !provider || !role || !validId || !outcome,
            onPress: () => { if (provider && role && outcome && validId) void submit({ action: "record", revision: form.revision, result: { provider, model: model.trim(), role, outcome } }); },
          })}</View>
        </View>
      ) : null}

      {form && mode === "history" ? (
        <View style={card}>
          <Text style={heading}>{en ? "Recent results" : "最近的结果"}</Text>
          {form.ratings.length === 0 ? <Text style={fine}>{en ? "No results yet." : "暂无结果。"}</Text> : null}
          {form.ratings.slice(0, limit).map(item => (
            <View key={item.id} style={[row, { justifyContent: "space-between" }]}>
              <View style={{ flex: 1, minWidth: 130 }}>
                <Text style={body}>{item.model} · {item.role}</Text>
                <Text style={fine}>{new Date(item.at).toLocaleString(en ? "en-US" : "zh-CN")} · {providerNames[item.provider]} · {names[item.outcome]}</Text>
              </View>
              {confirm?.action === "remove" && confirm.id === item.id ? confirmation : button({ title: en ? "Remove" : "删除", label: (en ? "Remove " : "删除 ") + item.model + " " + item.role,
                disabled: saving, onPress: () => setConfirm({ action: "remove", id: item.id, revision: form.revision }) })}
            </View>
          ))}
          {form.ratings.length > limit ? showMore : null}
          {confirm?.action === "clear" ? confirmation : form.ratings.length ? <View style={row}>{button({ title: en ? "Clear all ratings" : "清空所有评分", danger: true, disabled: saving,
            onPress: () => setConfirm({ action: "clear", revision: form.revision }) })}</View> : null}
        </View>
      ) : null}

      {reviewChanged ? <Text style={body}>{en ? "Ratings changed. Choose Export again to review the latest results." : "评分已变化。请再次选择导出以查看最新结果。"}</Text> : null}
      {evidence ? (
        <View style={card}>
          <Text style={heading}>{en ? "Share with Orchestrator" : "分享给编排器"}</Text>
          <Text style={fine}>{en
            ? "All roles · Up to 50 recent Codex and Antigravity groups. Routing requires five ratings for a model and role. Review model IDs and latest rating dates before copying. Nothing is sent automatically."
            : "全部角色 · 最多 50 组最近的 Codex 和 Antigravity 结果。路由需要每个模型及角色至少五项评分。复制前请检查模型 ID 和最近评分时间。不会自动发送。"}</Text>
          {evidence.evidence.length ? <>
            <View style={row}>{button({
              title: en ? "Copy for Orchestrator" : "复制给编排器", active: true,
              onPress: () => { void copyText(JSON.stringify(evidence)).then(
                () => toast.show(en ? "Copied. Paste into a routing preview." : "已复制。请粘贴至路由预览。"),
                () => toast.error(en ? "Clipboard unavailable. Select the JSON below." : "无法使用剪贴板。请选择下方 JSON。"),
              ); },
            })}</View>
            <Text selectable style={{ ...fine, color: colors.foreground }}>{JSON.stringify(evidence, null, 2)}</Text>
          </> : <Text style={body}>{en ? "Record a Codex or Antigravity result to prepare a routing preview." : "记录 Codex 或 Antigravity 结果以准备路由预览。"}</Text>}
        </View>
      ) : null}
    </ScrollView>
  );
}
