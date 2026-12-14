import type {
  PluginAgentCommandContext, PluginCommandCenterItemContribution, PluginScreenParams,
} from "@getpaseo/plugin/client";
import { modelId, modelProvider, type Provider } from "../../shared/usage/form";

type Agent = Pick<PluginAgentCommandContext["agent"], "provider" | "model">;
type Context = Pick<PluginAgentCommandContext, "openScreen"> & { agent: Agent };
export type RecordDraft = { record: string; provider?: Provider; model?: string };

// Screen params travel in the URL. Whitelist just these values in both directions.
function selection(input: { provider?: string; model?: string | null }) {
  const provider = input.provider && modelProvider(input.provider);
  if (!provider) return {};
  const model = modelId.safeParse(input.model);
  return model.success ? { provider, model: model.data } : { provider };
}

export function recordDraft(params?: PluginScreenParams): RecordDraft | null {
  if (typeof params?.record !== "string" || !/^[1-9][0-9]{0,14}$/.test(params.record)) return null;
  return { record: params.record, ...selection(params) };
}

export function rateAgentCommand() {
  // A second invocation for the same model must start with a fresh role and outcome.
  let invocation = 0;
  return {
    id: "rate-agent",
    title: "Rate this agent",
    context: "agent",
    icon: "ChartBar",
    keywords: ["rate", "outcome", "agent usage", "model form", "评分"],
    onSelect(context: Context) {
      const { provider, model } = selection(context.agent);
      const params: PluginScreenParams = { record: String(++invocation) };
      if (provider) params.provider = provider;
      if (model) params.model = model;
      context.openScreen({ screenId: "form", params });
    },
  } satisfies PluginCommandCenterItemContribution;
}
