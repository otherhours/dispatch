import { defineAgentTool, type PluginServerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { previewInput, previewRpc } from "../../shared/orchestrator/preview";
import { suggestionsRpc } from "../../shared/orchestrator/suggestions";
import { destinationId, maxRepairRounds, modelId, providers } from "../../shared/orchestrator/routing";
import { preview, suggestions } from "./preview";

const roleKey = "otherhours_role";
const marker = "[otherhours-orchestrator]";
const exclusion = z.union([z.enum(providers), z.string().regex(destinationId).refine(id => !id.includes("://"))]);

const plan = defineAgentTool({
  name: "otherhours_route",
  title: "Plan the delegation",
  description: "Preview a team from live profiles and selectable models. No agents are launched. " +
    "Use list_profiles first. Supply only relevant fresh quota windows and optional user-provided " +
    "aggregate ratings from Agent Usage. Never invent ratings. Omit account details, prompts and code. " +
    "Confirm with the user before starting workers or sending context to another provider.",
  input: previewInput.extend({
    unavailable: z.array(exclusion).max(32).optional()
      .describe("Provider or provider/model IDs to exclude, including failed workers on retry."),
    limits: z.array(z.strictObject({
      provider: z.enum(providers), model: z.string().regex(modelId).optional(),
      remainingPct: z.number().min(0).max(100), fetchedAt: z.iso.datetime({offset: true}).max(42),
      resetsAt: z.iso.datetime({offset: true}).max(42).optional(), stale: z.boolean().optional(),
    })).max(40).optional(),
    completedStages: z.number().int().min(0).max(3).optional()
      .describe("Number of whole stages verified by the lead in this round. Reset for a new plan or repair."),
    repairRound: z.number().int().min(0).max(maxRepairRounds + 1).optional()
      .describe("For changes only. Initial plan is 0. Rounds 1 and 2 repair then review. Round 3 stops."),
  }),
  async execute(input, context) {
    const result = await preview(input, context);
    return {text: JSON.stringify(result), structuredContent: result};
  },
});

export default function contribute(server: PluginServerContext) {
  server.handle(suggestionsRpc, async (input, context) => {
    if (!suggestionsRpc.input.safeParse(input).success) throw new Error("Model suggestions take no options.");
    const result = suggestionsRpc.output.safeParse(await suggestions(context));
    return result.success ? result.data : {suggestions: []};
  });

  // Screen previews run without a session. Keep both sides of the RPC limited to public fields.
  server.handle(previewRpc, async (input, context) => {
    const options = previewRpc.input.safeParse(input);
    if (!options.success) throw new Error("Invalid routing options.");
    const result = await preview(options.data, context);
    const checked = previewRpc.output.safeParse(result);
    if (!checked.success) throw new Error("Paseo could not produce a valid routing preview.");
    return checked.data;
  });

  // Persist the GUI profile's designation for resume. CLI uses an explicit role label.
  const unmark = server.addHook("agent.create.before", async ({request}) => {
    if (request.config.provider !== "codex" || request.config.systemPrompt?.split(/\r?\n/, 1)[0] !== marker) return;
    return {...request, metadata: {...request.metadata, [roleKey]: "orchestrator"}};
  });
  const detach = server.addHook("agent.open.before", async ({request}) => {
    if (request.purpose !== "interactive" || request.provider !== "codex") return;
    if (request.metadata?.[roleKey] !== "orchestrator" && request.labels?.[roleKey] !== "orchestrator") return;
    if (request.tools.some(t => t.name === plan.name)) return;
    return {...request, tools: [...request.tools, plan]};
  });
  return () => {unmark(); detach();};
}
