import registerGoals from "./server/goals/index";
import type { PluginServerContribution } from "@getpaseo/plugin/server";
import { moduleSettings, moduleStatus } from "./shared/modules";
import { startup } from "./server/modules";
import { resolvePaseoHome } from "./server/usage/scan/state";
import inbox from "./server/inbox";
import planner from "./server/orchestrator/index";
import usage from "./server/usage/index";
import bots from "./server/bots/index";

const contribute: PluginServerContribution = server => {
  const state = startup(resolvePaseoHome());
  server.registerSettings(moduleSettings);
  server.handle(moduleStatus, () => state);
  const cleanups: Array<() => void> = [];
  function stop() {
    for (const release of cleanups.splice(0).reverse()) {
      try { release(); } catch { console.warn("Dispatch module cleanup failed."); }
    }
  }
  try {
    if (state.active.gitlab) cleanups.push(inbox(server));
    if (state.active.planner) cleanups.push(planner(server), registerGoals(server, resolvePaseoHome(), state.active));
    if (state.active.usage) cleanups.push(usage(server));
    if (state.active.bots) cleanups.push(bots(server));
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
};

export default contribute;
