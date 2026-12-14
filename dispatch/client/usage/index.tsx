import type { PluginClientContext } from "@getpaseo/plugin/client";
import { rateAgentCommand } from "./form-route";
import { FormScreen } from "./form";
import { UsageScreen } from "./screen";
import { UsageSidebarItem } from "./sidebar";

export default function contribute(client: PluginClientContext) {
  const cleanups = [
    client.addScreen({ id: "usage", title: "Agent Usage", Component: UsageScreen }),
    client.addScreen({ id: "form", title: "Model form", Component: FormScreen }),
    client.addCommandCenterItem(rateAgentCommand()),
    client.addCommandCenterItem({
      id: "open-form",
      title: "Agent Usage · Model form",
      icon: "ChartBar",
      context: "global",
      keywords: ["form", "performance", "outcome", "model", "rate", "orchestrator", "模型表现"],
      onSelect(context) {
        context.openScreen({ screenId: "form" });
      },
    }),
    client.addSidebarFooterItem({ id: "usage", title: "Agent Usage", Component: UsageSidebarItem }),
    client.addCommandCenterItem({
      id: "open-usage",
      title: "Open Agent Usage",
      icon: "Activity",
      context: "global",
      keywords: ["usage", "用量", "token", "tokens", "积分", "agent usage"],
      onSelect(context) {
        context.openScreen({ screenId: "usage" });
      },
    }),
  ];
  return () => {
    for (const cleanup of cleanups) {
      try {
        cleanup();
      } catch {
        /* the host is tearing down already */
      }
    }
  };
}
