import { defineAgentTool, type PluginServerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { route, type Catalog } from "./server/router";

const roleKey="otherhours_role";
const marker="[otherhours-orchestrator]";
const plan=defineAgentTool({
  name:"otherhours_route",
  title:"Plan the delegation",
  description:"Plan Paseo workers using live profiles and selectable models. No agent is launched. Use list_profiles first. Pass only relevant fresh quota windows, no account identifiers, code, prompts or secrets. Omit unknown limits. Exclude failed provider/model IDs on retry.",
  input:z.object({
    intent:z.enum(["answer","investigate","plan","design","change","review","verify"]),
    complexity:z.enum(["small","standard","complex"]),
    ui:z.boolean().optional(),
    codexOnly:z.boolean().optional(),
    independentReview:z.boolean().optional(),
    minContextTokens:z.number().int().min(0).max(10000000).optional(),
    unavailable:z.array(z.string().max(180)).max(32).optional(),
    limits:z.array(z.object({
      provider:z.enum(["codex","antigravity"]),model:z.string().max(160).optional(),
      remainingPct:z.number().min(0).max(100),fetchedAt:z.string().max(42),
      resetsAt:z.string().max(42).optional(),stale:z.boolean().optional()
    })).max(40).optional()
  }),
  async execute(input,{agent,paseo,signal}) {
    signal.throwIfAborted();
    let active:Catalog[]=[];
    let profiles=[];
    if(input.intent!=="answer"){
      const {config}=await paseo.config.get();
      profiles=config.agentProfiles ?? [];
      const options={cwd:agent.cwd};
      const snap=await paseo.providers.waitForReady({...options,timeoutMs:8000})
        .catch(()=>paseo.providers.snapshot(options));
      const usable=snap.entries.filter(e=>e.provider==="codex" ||
        (e.provider==="antigravity" && !input.codexOnly));
      active=await Promise.all(usable.map(async e=>{
        if(e.status!=="ready" || e.enabled===false || e.models?.length) return e;
        const extra=await paseo.providers.listModels(e.provider,options).catch(()=>null);
        return {...e,models:extra?.models ?? []};
      }));
    }
    signal.throwIfAborted();
    const result=route(input,profiles,active);
    return {text:JSON.stringify(result),structuredContent:result};
  }
});
export default function contribute(server:PluginServerContext) {
  // Persist the GUI profile's designation for resume. CLI uses an explicit role label.
  const unmark=server.addHook("agent.create.before",async ({request})=>{
    if(request.config.provider!=="codex" || !request.config.systemPrompt?.startsWith(marker)) return;
    return {...request,metadata:{...request.metadata,[roleKey]:"orchestrator"}};
  });
  const detach=server.addHook("agent.open.before",async ({request})=>{
    if(request.purpose!=="interactive" || request.provider!=="codex") return;
    if(request.metadata?.[roleKey]!=="orchestrator" && request.labels?.[roleKey]!=="orchestrator")return;
    if(request.tools.some(t=>t.name===plan.name))return;
    return {...request,tools:[...request.tools,plan]};
  });
  return ()=>{unmark();detach()};
}
