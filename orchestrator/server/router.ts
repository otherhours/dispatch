// This module is deliberately pure. No agent creation, content logging, shell or network.
export type Provider = "codex" | "antigravity";
type Intent = "answer" | "investigate" | "plan" | "design" | "change" | "review" | "verify";
type Role = "Explorer" | "Architect" | "Builder" | "Designer" | "Reviewer" | "Verifier";
export type Quota = {
  provider: Provider; model?: string; remainingPct: number; fetchedAt: string;
  resetsAt?: string; stale?: boolean;
};
export type Request = {
  intent: Intent; complexity: "small" | "standard" | "complex"; ui?: boolean;
  codexOnly?: boolean; minContextTokens?: number; unavailable?: string[];
  limits?: Quota[]; independentReview?: boolean;
};
type Model = {
  id: string; label?: string; legacy?: boolean; isSelectable?: boolean; isDefault?: boolean;
  contextWindowMaxTokens?: number; thinkingOptions?: readonly {id: string}[];
  defaultThinkingOptionId?: string;
};
export type Catalog = {
  provider: string; enabled?: boolean; status: string; models?: readonly Model[];
  modes?: readonly {id:string; isUnattended?:boolean;permissionTier?:string}[];
};
type Profile = {id:string;name:string;provider:string;model?:string;thinkingOptionId?:string;modeId?:string};
const roles = {
  Architect: {profile:"Architect", families:["astra","sol","terra","luna"]},
  Explorer: {profile:"Architect", families:["luna","sol","astra","terra"]},
  Builder: {profile:"Builder", families:["sol","astra","terra","luna"]},
  Reviewer: {profile:"Reviewer", families:["sol","astra","terra","luna"]},
  Designer: {profile:"Designer", families:["terra","astra","sol","luna"]},
  Verifier: {profile:"Designer", families:["terra","sol","astra","luna"]},
} as const;

function stages(q:Request):Role[][] {
  const review:Role[] = q.ui ? ["Reviewer","Verifier"] : ["Reviewer"];
  switch(q.intent) {
    case "answer": return [];
    case "plan": return [q.ui ? ["Architect","Designer"] : ["Architect"]];
    case "investigate": return q.complexity === "complex" ? [["Explorer","Architect"]] : [["Explorer"]];
    case "review": return [review];
    case "verify": return [["Verifier"]];
    case "design": return [["Designer"]];
    case "change": {
      const before: Role[] = [];
      if (q.complexity === "complex") before.push("Architect");
      if (q.ui && q.complexity !== "small") before.push("Designer");
      return [...(before.length ? [before] : []), ["Builder"] as Role[],
              ...(q.complexity !== "small" || q.ui || q.independentReview ? [review] : [])];
    }
  }
}

// Only use fresh, scoped windows. No guess from costs, unrelated review pools or missing data.
export function remaining(provider:string,model:string,limits:Quota[],now:number) {
  const values:number[]=[];
  for (const w of limits) {
    if (w.provider !== provider || (w.model && w.model !== model) || w.stale) continue;
    const age=now-Date.parse(w.fetchedAt);
    if (!Number.isFinite(age) || age< -60000 || age>15*60000) continue;
    if (w.resetsAt && !(Date.parse(w.resetsAt)>now)) continue;
    if (Number.isFinite(w.remainingPct) && w.remainingPct>=0 && w.remainingPct<=100)
      values.push(w.remainingPct);
  }
  return values.length ? Math.min(...values) : null;
}
function thinking(m:Model,role:Role,q:Request,pinned?:string) {
  const available=(m.thinkingOptions || []).map(o=>o.id);
  if (pinned && available.includes(pinned)) return pinned;
  const target=role==="Explorer" || role==="Reviewer" || q.complexity==="complex" ? "high"
    : q.complexity==="small" ? "low" : "medium";
  return [target,m.defaultThinkingOptionId,"medium","low","high"].find(id=>id && available.includes(id));
}
function select(role:Role,q:Request,profiles:readonly Profile[],catalog:readonly Catalog[],now:number) {
  const spec=roles[role];
  const profile=profiles.find(p=>p.id==="otherhours-"+spec.profile.toLowerCase()) ||
                profiles.find(p=>p.name===spec.profile);
  const readOnly=role!=="Builder";
  const preferred=profile?.provider || "codex";
  const allowGoogle=!q.codexOnly && preferred==="antigravity" && ["Reviewer","Designer","Verifier"].includes(role);
  const order:Provider[]=allowGoogle ? ["antigravity","codex"] : ["codex"];
  const min=q.minContextTokens || 0;
  const excluded=new Set(q.unavailable || []);
  const families:readonly string[]=role==="Builder" && q.complexity==="complex"
    ? ["astra","sol","terra","luna"] : spec.families;
  const choices: {provider:Provider;modeId:string;model:Model;rank:number;quota:number|null;pinned:boolean}[]=[];
  const rejected=new Set<string>();
  for (const provider of order) {
    const entry=catalog.find(e=>e.provider===provider);
    const modeId=provider==="codex" ? "auto" : "default";
    if (!entry || entry.enabled===false || entry.status!=="ready" || excluded.has(provider)){
      rejected.add(provider+" unavailable"); continue;
    }
    const mode=entry.modes?.find(m=>m.id===modeId);
    if (!mode || mode.isUnattended || mode.permissionTier==="dangerous") {
      rejected.add(provider+" supervised mode unavailable");continue;
    }
    for(const m of entry.models || []) {
      if(!m.id || m.legacy || m.isSelectable===false || !/^[a-z0-9][a-z0-9._:/+-]*$/i.test(m.id) ||
         excluded.has(provider+"/"+m.id)) continue;
      if (min>0 && !(Number(m.contextWindowMaxTokens)>=min)) {
        rejected.add(provider+" context too small or unknown");continue;
      }
      const quota=remaining(provider,m.id,q.limits || [],now);
      if(quota===0){rejected.add(provider+"/"+m.id+" quota exhausted");continue;}
      const pinned=provider===preferred && profile?.model===m.id;
      const name=(m.id+" "+(m.label || "")).toLowerCase();
      const family=families.findIndex(f=>name.split(/[^a-z0-9]+/).includes(f));
      // Require a familiar family, a verified provider default, or a user pin.
      if(family<0 && !m.isDefault && !pinned && provider==="codex") continue;
      const version=m.id.match(/^gpt-(\d+)(?:\.(\d+))?/i);
      const recency=version ? Math.min(9,Number(version[1])*.65+Number(version[2]||0)*.03) : 0;
      const familyRank=family<0 ? 0 : (4-family)*14;
      const headroom=quota===null ? 0 : quota<=10 ? -180 : quota<=20 ? -25 : 2;
      const rank=(pinned?400:0)+(provider===preferred?100:0)+familyRank+recency+
        (m.isDefault?0.01:0)+headroom;
      choices.push({provider,modeId,model:m,rank,quota,pinned});
    }
  }
  choices.sort((a,b)=>b.rank-a.rank || a.model.id.localeCompare(b.model.id));
  const pick=choices[0];
  const base={role,profile:profile?.name || spec.profile,access:readOnly?"review only":"sole writer"};
  if(!pick) return {...base,blocked:[...rejected].join(", ") || "No eligible model. Check the live provider catalog."};
  const {provider,modeId,model,quota,pinned}=pick;
  const why:string[]=[];
  if (provider!==preferred) why.push(q.codexOnly?"Codex-only request":"preferred provider unavailable, constrained or under quota pressure");
  if (profile?.model && !pinned) why.push("profile pin unavailable or excluded");
  if (pinned) why.push("saved model");
  else why.push(provider==="codex"?"role and complexity preference":"configured Antigravity role");
  if (min) why.push("context requirement met");
  if (quota!==null && quota<=10) why.push("low remaining quota");
  const effort=thinking(model,role,q,provider===preferred?profile?.thinkingOptionId:undefined);
  const settings={
    modeId,
    ...(effort ? {thinkingOptionId:effort} : {}),
    ...(provider==="codex" && readOnly ? {features:{sandbox_mode:"read-only",approval_policy:"on-request"}} : {}),
  };
  return {...base,provider:provider+"/"+model.id,settings,remainingPct:quota,
    contextTokens:model.contextWindowMaxTokens??null,reason:why.join(", ")};
}
export function route(q:Request,profiles:readonly Profile[],catalog:readonly Catalog[],now=Date.now()) {
  const lanes=stages(q);
  return {
    intent:q.intent, leadOnly:lanes.length===0, parallelLimit:2, maxRepairRounds:2,
    stages:lanes.map(stage=>stage.map(r=>select(r,q,profiles,catalog,now))),
    guidance:"Run one stage at a time. A null percentage means unknown. Do not launch blocked roles or duplicate a writer."
  };
}
