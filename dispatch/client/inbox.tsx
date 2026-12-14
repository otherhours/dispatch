import { useAgents, type PluginClientContext, type PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { Text } from "react-native";
import { DispatchScreen } from "./screen";
import { sessionSignal } from "./queue";

function DispatchLink({ host, theme, currentScreen, openScreen }: PluginSidebarItemProps) {
  const waiting = useAgents({
    hosts: [host.id],
    where: agent => sessionSignal(agent)?.lane === "attention",
  });
  return (
    <SidebarRow
      icon="RadioTower"
      label="Dispatch"
      active={currentScreen?.screenId === "dispatch"}
      onPress={() => openScreen({ screenId: "dispatch" })}
      trailing={waiting.length ? (
        <Text style={{ color: theme.colors.statusWarning, fontWeight: "700" }}>{waiting.length}</Text>
      ) : undefined}
    />
  );
}

export default function contribute(client: PluginClientContext, Screen = DispatchScreen) {
  const dispose = [
    client.addScreen({ id: "dispatch", title: "Dispatch", Component: Screen }),
    client.addSidebarHeaderItem({ id: "dispatch", title: "Dispatch", Component: DispatchLink }),
    client.addCommandCenterItem({
      id: "open-dispatch", title: "Open Dispatch", context: "global", icon: "RadioTower",
      keywords: ["gitlab", "merge requests", "agent", "queue", "attention", "handoff"],
      onSelect(context) { context.openScreen({ screenId: "dispatch" }); },
    }),
  ];
  return () => { for (const cleanup of dispose.reverse()) cleanup(); };
}
