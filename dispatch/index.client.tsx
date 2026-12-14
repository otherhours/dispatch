import type { PluginClientContext, PluginScreenProps, PluginSurfaceProps } from "@getpaseo/plugin/client";
import { useEffect, useSyncExternalStore } from "react";
import { moduleStatus } from "./shared/modules";
import { Home, Pending, Settings } from "./client/suite";
import inbox from "./client/inbox";
import bots, { type AssistantViews } from "./client/bots/index";
import tools from "./client/tools/index";
import planner from "./client/orchestrator/index";
import usage from "./client/usage/index";

export default function contribute(client: PluginClientContext) {
  type Page = "modules" | "bots" | "usage";
  let page: Page = "modules";
  function settings(next: Page) {
    page = next;
    client.openSettings("modules");
  }
  const assistants: AssistantViews = { openSettings: () => settings("bots") };
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  let closed = false;
  let current: import("./shared/modules").ModuleStatus | null | undefined;
  const latest = () => current;
  function useSuite() {
    const status = useSyncExternalStore(subscribe, latest, latest);
    return status ? { status, settings, assistants } : status;
  }
  function Screen(props: PluginScreenProps) {
    const suite = useSuite();
    return suite ? <Home key={props.host.id} screen={props} suite={suite} /> :
      <Pending surface={props} retry={suite === null ? load : undefined} />;
  }
  function Preferences(props: PluginSurfaceProps) {
    const suite = useSuite();
    useEffect(() => () => { page = "modules"; }, []);
    return suite ? <Settings key={props.host.id} surface={props} suite={suite} initial={page} /> :
      <Pending surface={props} retry={suite === null ? load : undefined} />;
  }
  const release = [
    inbox(client, Screen),
    client.addSettingsScreen({ id: "modules", title: "Dispatch settings", icon: "Settings", Component: Preferences }),
  ];
  function disposeFrom(offset: number) {
    for (const remove of release.splice(offset).reverse()) {
      try { remove(); } catch { /* Continue closing the remaining contributions. */ }
    }
  }
  async function load() {
    if (closed || current) return;
    const start = release.length;
    current = undefined;
    listeners.forEach(notify => notify());
    try {
      const status = moduleStatus.output.parse(await client.rpc(moduleStatus, {}));
      if (closed) return;
      const flags = status.active;
      if (flags.planner) release.push(planner(client, flags.usage));
      if (flags.composer) release.push(tools(client));
      if (flags.usage) release.push(usage(client));
      if (flags.bots) release.push(bots(client, assistants));
      current = status;
    } catch {
      if (closed) return;
      disposeFrom(start);
      current = null;
    }
    listeners.forEach(notify => notify());
  }
  void load();
  return () => { closed = true; listeners.clear(); disposeFrom(0); };
}
