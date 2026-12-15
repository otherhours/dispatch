import { ObsidianReview } from "./obsidian-review";
import { ProjectTeamPanel } from "./project-team";
import { obsidianReviewCard, obsidianReviewKind } from "../../shared/bots/obsidian";
import { ConnectCard } from "./connect";
import { connectCard, connectCardKind } from "../../shared/bots/connect";
import { MAIL_CARD_KIND, mailCard } from "../../shared/bots/mail";
import { setMailSettingsNavigation } from "./mail-settings";
import { MailCard } from "./mail-card";
import { mailConnectionTimeline } from "./mail-timeline";
import { useEffect, type ComponentType } from "react";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { type PluginClientContext, type PluginScreenProps, type PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { AssistantSidebar } from "./sidebar";
import { connectAssistantHost } from "./data";
import { messages } from "./strings";
import { UiMetrics } from "./ui";
import { installReviews } from "./reviews";
import { resumeMailEventEditor } from "./event-tasks";
import { BotPluginSettings } from "./approval-settings";
import { REVIEW_KIND, reviewRow, scheduledResult, SCHEDULE_RESULT_KIND } from "../../shared/bots/bots";
import { ScheduledResult } from "./schedule-result";
import { BOT_DELEGATION_ATTACHMENT, botDelegationSearch, DELEGATION_STARTED_KIND, delegationStarted } from "../../shared/bots/delegation";
import { CompactDelegationComposer, DelegationComposerItem, DelegationStarted } from "./delegation";
import { delegationTimeline } from "./delegation-timeline";
import { registerBotShortcuts } from "./bot-shortcuts";
import { PrivateMcpAuthNotice } from "./private-mcp";
import { privateMcpAuth, privateMcpAuthKind, privateMcpTimeline } from "./private-mcp-timeline";

function OpenChat({ navigation, params }: PluginScreenProps) {
  // Paseo 0.17 exposes native Agent navigation to screens, but not to sidebar items.
  const { agentId, serverId } = params;
  useEffect(() => {
    if (navigation && agentId && serverId) navigation.openAgent({ agentId, serverId });
  }, [navigation, agentId, serverId]);
  return null;
}

export interface AssistantViews {
  openSettings(): void;
  Settings?: ComponentType<PluginSurfaceProps>;
  Directory?: ComponentType<PluginSurfaceProps>;
}

export default function contribute(client: PluginClientContext, views?: AssistantViews) {
  const { cache, disconnect } = connectAssistantHost(client);
  const reviews = installReviews(client, cache);
  const removeShortcuts = registerBotShortcuts(client);
  const openPluginSettings = views?.openSettings ?? (typeof client.openSettings === "function" ? () => client.openSettings("approvals") : undefined);
  function Sidebar(props: PluginSidebarItemProps) {
    const compact = props.layout.compact || props.layout.platform !== "web";
    const reviewScopes = reviews.useScopes() ?? undefined;
    return <QueryClientProvider client={cache}>
      <UiMetrics compact={compact}>{compact && <CompactDelegationComposer />}<AssistantSidebar key={props.host.id} {...props}
        reviewScopes={reviewScopes} shortcutsEnabled={Boolean(removeShortcuts)}
        onOpenPluginSettings={openPluginSettings} /></UiMetrics>
    </QueryClientProvider>;
  }

  const removeTeam: Array<() => void> = [];
  if (typeof client.addAgentPanel === "function" && typeof client.addCommandCenterItem === "function") {
    removeTeam.push(client.addAgentPanel({ id: "project-team", title: "Project team", icon: "UsersRound", Component: ProjectTeamPanel }));
    removeTeam.push(client.addCommandCenterItem({
      id: "project-team", title: "Project team", icon: "UsersRound", context: "agent",
      keywords: ["specialists", "delegation", "bots"],
      onSelect(context) { context.openPanel("project-team"); },
    }));
  }
  const removeSidebar = client.addSidebarHeaderItem({ id: "assistants", title: messages.message("assistants"), Component: Sidebar });
  let mailRequested = false;
  let disposed = false;
  let removeSettingsNavigation: (() => void) | undefined;
  if (openPluginSettings) {
    void client.paseo.hosts.list().then(({ self }) => {
      if (disposed) return;
      removeSettingsNavigation = setMailSettingsNavigation(self.serverId, () => {
        mailRequested = true;
        openPluginSettings();
      });
    }).catch(() => undefined);
  }
  function Settings(props: import("@getpaseo/plugin/client").PluginSurfaceProps) {
    const initial = mailRequested;
    useEffect(() => {
      mailRequested = false;
      return () => { if (initial) resumeMailEventEditor(props.host.id); };
    }, [props.host.id]);
    return <QueryClientProvider client={cache}>
      <UiMetrics compact={props.layout.compact || props.layout.platform !== "web"}>
        <BotPluginSettings {...props} mailInitially={initial} />
      </UiMetrics>
    </QueryClientProvider>;
  }
  if (views) {
    views.Settings = Settings;
    views.Directory = function Directory(props) {
      const reviewScopes = reviews.useScopes() ?? undefined;
      return <QueryClientProvider client={cache}>
        <UiMetrics compact={props.layout.compact || props.layout.platform !== "web"}>
          <AssistantSidebar key={props.host.id} {...props} openScreen={client.openScreen} reviewScopes={reviewScopes}
            shortcutsEnabled={false} onOpenPluginSettings={openPluginSettings} />
        </UiMetrics>
      </QueryClientProvider>;
    };
  }
  const removeSettings = views ? () => {} : client.addSettingsScreen({
    id: "approvals", title: messages.message("pluginSettings"), icon: "ClipboardCheck", Component: Settings,
  });
  const removeNavigation = client.addScreen({ id: "open-chat", title: messages.message("assistants"), Component: OpenChat });
  const removeResult = client.addTimelineRenderer({
    kind: SCHEDULE_RESULT_KIND, version: 1, schema: scheduledResult,
    Component: (props) => <QueryClientProvider client={cache}><ScheduledResult {...props} openScreen={client.openScreen} /></QueryClientProvider>,
  });
  const removeMail = client.addTimelineRenderer({
    kind: MAIL_CARD_KIND, version: 1, schema: mailCard,
    Component: (props) => <QueryClientProvider client={cache}><MailCard {...props} /></QueryClientProvider>,
  });
  const removeConnect = client.addTimelineRenderer({
    kind: connectCardKind, version: 1, schema: connectCard,
    Component: (props) => <QueryClientProvider client={cache}><ConnectCard {...props} /></QueryClientProvider>,
  });
  const removeObsidianReview = client.addTimelineRenderer({
    kind: obsidianReviewKind, version: 1, schema: obsidianReviewCard,
    Component: (props) => <QueryClientProvider client={cache}><ObsidianReview {...props} /></QueryClientProvider>,
  });
  const removeReview = client.addTimelineRenderer({
    kind: REVIEW_KIND, version: 1, schema: reviewRow, Component: reviews.Timeline,
  });
  const removeDelegationSource = client.addAttachmentSource?.({
    id: BOT_DELEGATION_ATTACHMENT, title: messages.message("delegationSourceTitle"), icon: "Bot",
    pickerTitle: messages.message("delegationAdd"), searchPlaceholder: messages.message("delegationSearch"),
    search: botDelegationSearch,
  });
  const removeDelegation = client.addComposerItem?.({ id: "bot-delegation", Component: DelegationComposerItem });
  const removeDelegationStarted = client.addTimelineRenderer({
    kind: DELEGATION_STARTED_KIND, version: 1, schema: delegationStarted,
    Component: (props) => <DelegationStarted {...props} openRun={(agentId) => {
      client.openScreen({ screenId: "open-chat", params: { agentId, serverId: props.host.id } });
    }} />,
  });
  const removeDelegationTimeline = client.addTimelineTransformer?.(delegationTimeline);
  const removeMailTimeline = client.addTimelineTransformer?.(mailConnectionTimeline);
  const removeMcpTimeline = client.addTimelineTransformer?.(privateMcpTimeline);
  const removeMcpAuth = client.addTimelineRenderer({ kind: privateMcpAuthKind, version: 1, schema: privateMcpAuth,
    Component: (props) => <QueryClientProvider client={cache}><PrivateMcpAuthNotice {...props} /></QueryClientProvider> });
  return () => { for (const remove of removeTeam) remove(); disposed = true; removeSettingsNavigation?.(); removeShortcuts?.(); removeMcpTimeline?.(); removeMcpAuth(); removeMailTimeline?.(); removeDelegationTimeline?.(); removeDelegationStarted(); removeDelegation?.(); removeDelegationSource?.(); reviews.dispose(); removeReview(); removeObsidianReview(); removeConnect(); removeMail(); removeSidebar(); removeSettings(); removeNavigation(); removeResult(); disconnect(); };
}
