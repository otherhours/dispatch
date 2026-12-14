import type { PluginServerContext } from "@getpaseo/plugin/server";
import { createFormStore } from "./form-store";
import { pluginDataDir } from "./scan/state";
import { savedRatingsRpc } from "../../shared/orchestrator/preview";
import { exportEvidence, formGetRpc, formChangeRpc, modelId, modelProvider } from "../../shared/usage/form";
import { createUsageService } from "./service";
import { usageAgentRpc, usageAgentsGetRpc, usageAgentsSetRpc, usageFormModelsRpc, usageHostsListRpc, usageHostsSetRpc, usageHostsTestRpc, usagePrefsGetRpc, usagePrefsSetRpc, usageRefreshRpc, usageReportRpc } from "../../shared/usage/usage";

export default function contribute(server: PluginServerContext) {
  const service = createUsageService();
  const form = createFormStore(pluginDataDir());
  server.handle(savedRatingsRpc, async () => {
    const { ratings, now } = await form.get();
    return savedRatingsRpc.output.parse(exportEvidence(ratings, now));
  });
  server.handle(formGetRpc, () => form.get());
  server.handle(formChangeRpc, (input) => form.change(input));
  server.handle(usageFormModelsRpc, async () => {
    const report = await service.report("30d", { localOnly: true });
    const models = report.models
      .filter(item => modelProvider(item.agent) && modelId.safeParse(item.model).success)
      .map(({ agent, model, totalTokens, costUsd, costSource }) => ({ agent, model, totalTokens, costUsd, costSource }));
    return { models, scanning: report.scanning };
  });
  server.handle(usageReportRpc, (input) => service.report(input.range, input.origin, input.from || input.to ? { from: input.from, to: input.to } : undefined, input.granularity));
  server.handle(usageRefreshRpc, () => service.refresh());
  server.handle(usageAgentRpc, (input) => service.agentReport(input.agent, input.range, input.origin, input.from || input.to ? { from: input.from, to: input.to } : undefined, input.granularity));
  server.handle(usageHostsListRpc, () => service.hostsList());
  server.handle(usageHostsSetRpc, (input) => service.hostsSet(input.hosts));
  server.handle(usageHostsTestRpc, (input) => service.hostTest(input.host));
  server.handle(usageAgentsGetRpc, () => service.agentsGet());
  server.handle(usageAgentsSetRpc, (input) => service.agentsSet(input.agents));
  server.handle(usagePrefsGetRpc, (input) => service.prefsGet(input.locale));
  server.handle(usagePrefsSetRpc, (input) => service.prefsSet(input));
  const offTurnEnded = server.on("agent.turn_ended", () => {
    service.markDirty();
  });
  return () => {
    offTurnEnded();
    service.stop();
  };
}
