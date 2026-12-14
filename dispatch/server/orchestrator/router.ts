// Deliberately pure. No agent creation, content logging, shell or network.
import { budgetAgeMs } from "../../shared/orchestrator/budget.ts";
import { scorecard } from "./evidence.ts";
import {
  draftModelId, maxRepairRounds, modelId, suggestionIds, type complexities, type intents,
  type Evidence, type Provider, type Role, type SuggestionId,
} from "../../shared/orchestrator/routing.ts";
export type { Provider } from "../../shared/orchestrator/routing.ts";

type Intent = typeof intents[number];
export type Quota = {
  provider: Provider; model?: string; remainingPct: number; fetchedAt: string;
  resetsAt?: string; stale?: boolean;
};
export type Request = {
  intent: Intent; complexity: typeof complexities[number]; ui?: boolean;
  codexOnly?: boolean; minContextTokens?: number; unavailable?: string[];
  limits?: Quota[]; independentReview?: boolean; evidence?: Evidence[];
  repairRound?: number; completedStages?: number;
};
type Model = {
  id: string; provider?: string; label?: string; legacy?: boolean; isSelectable?: boolean; isDefault?: boolean;
  contextWindowMaxTokens?: number; thinkingOptions?: readonly {id: string}[];
  defaultThinkingOptionId?: string;
};
export type Catalog = {
  provider: string; enabled?: boolean; status: string; models?: readonly Model[];
  modes?: readonly {id: string; isUnattended?: boolean; permissionTier?: string}[];
};
export type Profile = {id: string; name: string; provider: string; model?: string; thinkingOptionId?: string};

const roles = {
  Architect: {profile: "Architect", families: ["astra", "sol", "terra", "luna"],
    handoff: "Return a scoped plan, affected files, constraints and acceptance checks."},
  Explorer: {profile: "Architect", families: ["luna", "sol", "astra", "terra"],
    handoff: "Return relevant file locations, observed behavior and open questions."},
  Builder: {profile: "Builder", families: ["sol", "astra", "terra", "luna"],
    handoff: "Implement the agreed scope as the only writer. Return the diff summary, checks run and pending risks."},
  Reviewer: {profile: "Reviewer", families: ["sol", "astra", "terra", "luna"],
    handoff: "Inspect the diff independently. Report concrete regressions with locations or state what remains unverified."},
  Designer: {profile: "Designer", families: ["terra", "astra", "sol", "luna"],
    handoff: "Return interaction states, layout decisions and accessibility checks."},
  Verifier: {profile: "Designer", families: ["terra", "sol", "astra", "luna"],
    handoff: "Verify the acceptance checks. Report observed outcomes and any untested cases."},
} as const;

function stages(q: Request): Role[][] {
  const review: Role[] = q.ui ? ["Reviewer", "Verifier"] : ["Reviewer"];
  switch (q.intent) {
    case "answer": return [];
    case "plan": return [q.ui ? ["Architect", "Designer"] : ["Architect"]];
    case "investigate": return q.complexity === "complex" ? [["Explorer", "Architect"]] : [["Explorer"]];
    case "review": return [review];
    case "verify": return [["Verifier"]];
    case "design": return [["Designer"]];
    case "change": {
      if (q.repairRound) return [["Builder"], review];
      const before: Role[] = [];
      if (q.complexity === "complex") before.push("Architect");
      if (q.ui && q.complexity !== "small") before.push("Designer");
      return [...(before.length ? [before] : []), ["Builder"],
              ...(q.complexity !== "small" || q.ui || q.independentReview ? [review] : [])];
    }
  }
}

// Stage counts are supplied by the lead. Do not rediscover or reassign completed work.
function checkedStages(q: Request) {
  const round = q.repairRound ?? 0;
  const completed = q.completedStages ?? 0;
  const lanes = stages(q);
  if (!Number.isInteger(round) || round < 0 || round > maxRepairRounds || (round > 0 && q.intent !== "change") ||
      !Number.isInteger(completed) || completed < 0 || completed > lanes.length) return;
  return lanes;
}

// Only use fresh, scoped windows. No guess from costs, unrelated review pools or missing data.
export function remaining(provider: string, model: string, limits: Quota[], now: number) {
  const values: number[] = [];
  for (const w of limits) {
    if (w.provider !== provider || (w.model && w.model !== model) || w.stale) continue;
    const age = now - Date.parse(w.fetchedAt);
    if (!Number.isFinite(age) || age < -60000 || age >= budgetAgeMs) continue;
    if (w.resetsAt && !(Date.parse(w.resetsAt) > now)) continue;
    if (Number.isFinite(w.remainingPct) && w.remainingPct >= 0 && w.remainingPct <= 100)
      values.push(w.remainingPct);
  }
  return values.length ? Math.min(...values) : null;
}

function thinking(m: Model, role: Role, q: Request, pinned?: string) {
  const available = (m.thinkingOptions || []).map(o => o.id).filter(id => modelId.test(id) && !id.includes("://"));
  if (pinned && available.includes(pinned)) return pinned;
  const target = role === "Explorer" || role === "Reviewer" || q.complexity === "complex" ? "high"
    : q.complexity === "small" ? "low" : "medium";
  return [target, m.defaultThinkingOptionId, "medium", "low", "high"].find(id => id && available.includes(id));
}

type Ratings = ReturnType<typeof scorecard>;
type Choice = {
  provider: Provider; modeId: string; model: Model; quota: number | null; pinned: boolean;
  score: number; rating: ReturnType<Ratings>;
};

function preferences(role: Role, q: Request, profiles: readonly Profile[]) {
  const spec = roles[role];
  const profile = profiles.find(p => p.id === "otherhours-" + spec.profile.toLowerCase()) ||
                  profiles.find(p => p.name === spec.profile);
  const preferred = profile?.provider || "codex";
  const allowGoogle = !q.codexOnly && preferred === "antigravity" && ["Reviewer", "Designer", "Verifier"].includes(role);
  const order: Provider[] = allowGoogle ? ["antigravity", "codex"] : ["codex"];
  return {profile, preferred, order};
}

export function providersFor(q: Request, profiles: readonly Profile[]) {
  const pending = checkedStages(q)?.slice(q.completedStages ?? 0) ?? [];
  return new Set(pending.flat().flatMap(role => preferences(role, q, profiles).order));
}

function select(role: Role, q: Request, profiles: readonly Profile[], catalog: readonly Catalog[], now: number, ratings: Ratings) {
  const spec = roles[role];
  const readOnly = role !== "Builder";
  const {profile, preferred, order} = preferences(role, q, profiles);
  const min = q.minContextTokens || 0;
  const excluded = new Set(q.unavailable || []);
  const families: readonly string[] = role === "Builder" && q.complexity === "complex"
    ? ["astra", "sol", "terra", "luna"] : spec.families;
  const choices: Choice[] = [];
  const rejected = new Set<string>();
  for (const provider of order) {
    const entry = catalog.find(e => e.provider === provider);
    const modeId = provider === "codex" ? "auto" : "default";
    if (!entry || entry.enabled === false || entry.status !== "ready" || excluded.has(provider)) {
      rejected.add(provider + " unavailable");
      continue;
    }
    const mode = entry.modes?.find(m => m.id === modeId);
    if (!mode || mode.isUnattended || mode.permissionTier === "dangerous") {
      rejected.add(provider + " supervised mode unavailable");
      continue;
    }
    const seen = new Set<string>();
    for (const m of entry.models || []) {
      if (!m.id || !modelId.test(m.id) || m.id.includes("://") || seen.has(m.id) || (m.provider && m.provider !== provider)) continue;
      seen.add(m.id);
      if (m.legacy || m.isSelectable === false || excluded.has(provider + "/" + m.id)) continue;
      if (min > 0 && (!Number.isSafeInteger(m.contextWindowMaxTokens) || (m.contextWindowMaxTokens ?? 0) < min)) {
        rejected.add(provider + " context too small or unknown");
        continue;
      }
      const quota = remaining(provider, m.id, q.limits || [], now);
      if (quota === 0) {
        rejected.add(provider + " quota exhausted");
        continue;
      }
      const pinned = provider === preferred && profile?.model === m.id;
      const words = (m.id + " " + (m.label || "")).toLowerCase().split(/[^a-z0-9]+/);
      const family = families.findIndex(f => words.includes(f));
      if (family < 0 && !m.isDefault && !pinned && provider === "codex") continue;
      const version = m.id.match(/^gpt-(\d+)(?:\.(\d+))?/i);
      const recency = version ? Math.min(9, Number(version[1]) * .65 + Number(version[2] || 0) * .03) : 0;
      const score = (family < 0 ? 0 : (4 - family) * 14) + recency +
        (m.isDefault ? .01 : 0) + (quota !== null && quota > 20 ? 2 : 0);
      choices.push({provider, modeId, model: m, quota, pinned, score, rating: ratings(provider, m.id, role)});
    }
  }

  const base = {role, profile: spec.profile, access: readOnly ? "review only" : "sole writer", handoff: spec.handoff};
  if (!choices.length) return {...base, blocked: [...rejected].join(", ") || "No eligible model. Check the live provider catalog."};

  const score = (item: Choice, rated: boolean) => item.score + (rated ? item.rating?.adjustment ?? 0 : 0);
  // Apply ratings only within the same quota and provider preference tier.
  const low = (item: Choice, threshold: number) => Number(item.quota !== null && item.quota <= threshold);
  const compare = (a: Choice, b: Choice, rated = true) =>
    Number(b.pinned) - Number(a.pinned) ||
    low(a, 10) - low(b, 10) ||
    Number(b.provider === preferred) - Number(a.provider === preferred) ||
    low(a, 20) - low(b, 20) ||
    score(b, rated) - score(a, rated) || a.model.id.localeCompare(b.model.id);
  const baseline = choices.reduce((best, item) => compare(item, best, false) < 0 ? item : best);
  choices.sort(compare);
  const [pick, backup] = choices;
  const {provider, modeId, model, quota, pinned, rating} = pick;
  const why: string[] = [];
  if (provider !== preferred) why.push(q.codexOnly ? "Codex-only request" : "preferred provider unavailable, constrained or under quota pressure");
  if (profile?.model && !pinned) why.push("profile pin unavailable or excluded");
  if (pinned) why.push("saved model");
  else if (pick !== baseline) why.push("rated outcomes changed the choice from " + baseline.model.id);
  else if (provider !== "codex") why.push("configured Antigravity role");
  else why.push(model.isDefault ? "eligible provider default" : "role and complexity preference");
  if (min) why.push("context requirement met");
  if (!pinned && choices.some(item => low(item, 10) > low(pick, 10) ||
      (item.provider === provider && low(item, 20) > low(pick, 20)))) why.push("avoided a low-quota option");
  if (quota === null) why.push("quota unknown");
  else if (quota <= 20) why.push("low remaining quota");
  const effort = thinking(model, role, q, provider === preferred ? profile?.thinkingOptionId : undefined);
  const settings = {
    modeId,
    ...(effort ? {thinkingOptionId: effort} : {}),
    ...(provider === "codex" && readOnly ? {features: {sandbox_mode: "read-only", approval_policy: "on-request"}} : {}),
  };
  const context = model.contextWindowMaxTokens;
  return {...base, provider: provider + "/" + model.id, settings, remainingPct: quota,
    contextTokens: context && Number.isSafeInteger(context) && context > 0 ? context : null, reason: why.join(", "),
    ...(rating ? {rating} : {}),
    ...(pick !== baseline && baseline.rating ? {baselineRating: baseline.rating} : {}),
    fallback: backup ? {provider: backup.provider + "/" + backup.model.id, remainingPct: backup.quota} : null};
}

const taskRole: Record<SuggestionId, Role> = {
  build: "Builder", "complex-build": "Builder", investigate: "Explorer", plan: "Architect",
  review: "Reviewer", design: "Designer", verify: "Verifier",
};

// A draft needs one exact model per task, including the Builder for a complex change.
// Reuse the planner's selector against a single catalog without quotas or rating data.
export function suggestModels(profiles: readonly Profile[], catalog: readonly Catalog[]) {
  const entry = catalog.find(item => item.provider === "codex");
  if (!entry) return [];
  const models = entry.models?.filter(model => typeof model.id === "string" && draftModelId.test(model.id));
  const codex = [{...entry, models}];
  const now = Date.now();
  return suggestionIds.flatMap(id => {
    const intent = id === "build" || id === "complex-build" ? "change" : id;
    const complexity = id === "complex-build" ? "complex" : "standard";
    const pick = select(taskRole[id], {intent, complexity, codexOnly: true}, profiles, codex, now, () => undefined);
    if ("blocked" in pick) return [];
    return [{id, model: pick.provider.slice("codex/".length), reason: pick.reason}];
  });
}

export function route(q: Request, profiles: readonly Profile[], catalog: readonly Catalog[], now = Date.now()) {
  const round = q.repairRound ?? 0;
  const completed = q.completedStages ?? 0;
  const base = {intent: q.intent, parallelLimit: 2, maxRepairRounds, repairRound: round};
  const lanes = checkedStages(q);
  if (!lanes) {
    return {...base, leadOnly: true, stages: [], next: {action: "stop"},
      guidance: "Check the stage and repair counts with the lead. Stop after two repair rounds."};
  }
  const ratings = scorecard(q.evidence, now);
  const plan = lanes.map((stage, i) => stage.map(role => i < completed
    ? {role, completed: true}
    : select(role, q, profiles, catalog, now, ratings)));
  const pending = plan[completed];
  if (!pending) return {...base, leadOnly: true, stages: plan, next: {action: "finish"},
    guidance: "No more workers. Summarize outcomes and unresolved checks for the user."};

  const blocked = pending.some(worker => "blocked" in worker);
  return {...base, leadOnly: false, stages: plan, next: {
    action: blocked ? "resolve" : "confirm",
    stage: completed + 1,
    roles: pending.map(worker => worker.role),
    crossProvider: pending.some(worker => "provider" in worker && worker.provider.startsWith("antigravity/")),
  }, guidance: blocked ? "Pause this stage. Resolve the blocker and preview again before launching any worker." :
    "Ask before starting workers or sharing with another provider. Wait for all handoffs before advancing. " +
    "Retry only after stopping the failed worker and rerouting with its provider/model excluded."};
}
