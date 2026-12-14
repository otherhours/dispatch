import type { PluginClientContext } from "@getpaseo/plugin/client";
import { ModelPicker } from "./model-picker";
import { TeamPlanner } from "./planner";

export default function contribute(client: PluginClientContext, savedRatings = false) {
  const screen = client.addScreen({ id: "team-planner", title: "Team planner", Component: props => <TeamPlanner {...props} savedRatings={savedRatings} /> });
  const command = client.addCommandCenterItem({
    id: "plan-team", context: "global", title: "Orchestrator · Plan a team", icon: "Users",
    keywords: ["team", "planner", "models", "agents", "orchestrator", "preview", "routing"],
    onSelect(context) { context.openScreen({ screenId: "team-planner" }); },
  });
  const picker = client.addComposerItem({ id: "model-for-task", Component: ModelPicker });
  return () => { picker(); command(); screen(); };
}
