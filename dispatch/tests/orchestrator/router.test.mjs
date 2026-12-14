import test from "node:test";
import assert from "node:assert/strict";
import { route, remaining } from "../../server/orchestrator/router.ts";
import { preview, suggestions } from "../../server/orchestrator/preview.ts";
const now = Date.parse("2026-12-13T11:00:00Z");
const profiles = ["Architect","Builder","Designer","Reviewer","Desk"].map(name=>({
  id:"otherhours-"+name.toLowerCase(),name,provider:["Reviewer","Designer"].includes(name)?"antigravity":"codex"
}));
const model=(id, extra={})=>({id,thinkingOptions:["low","medium","high"].map(id=>({id})),contextWindowMaxTokens:260000,...extra});
const codex={provider:"codex",status:"ready",modes:[{id:"auto"}],models:[
  model("gpt-6-astra"),model("gpt-6.2-astra"),model("gpt-6.2-sol",{contextWindowMaxTokens:480000}),model("gpt-6-luna"),model("gpt-6.1-terra")
]};
const agy={provider:"antigravity",status:"ready",modes:[{id:"default"}],models:[model("example-visual",{isDefault:true})]};
const catalog=[codex,agy];
const ask=(intent,options={},ps=profiles,cs=catalog)=>route({intent,complexity:"standard",...options},ps,cs,now);
const first=(...args)=>ask(...args).stages[0][0];
const quota=(provider,remainingPct,extra={})=>({provider,remainingPct,fetchedAt:new Date(now-12000).toISOString(),...extra});
const roles=result=>result.stages.map(stage=>stage.map(r=>r.role));
test("ordinary questions have no workers",()=>assert.deepEqual(ask("answer").stages,[]));
test("exploration prefers Luna, planning prefers Astra and no writer",()=>{
  assert.equal(first("investigate").provider,"codex/gpt-6-luna");
  assert.equal(first("plan").provider,"codex/gpt-6.2-astra");
  assert.deepEqual(roles(ask("plan",{ui:true})),[["Architect","Designer"]]);
});
test("role, task difficulty and thinking options affect model selection",()=>{
  assert.equal(first("change").provider,"codex/gpt-6.2-sol");
  assert.equal(first("change",{complexity:"small"}).settings.thinkingOptionId,"low");
  const r=ask("change",{complexity:"complex",ui:true});
  assert.deepEqual(roles(r),[["Architect","Designer"],["Builder"],["Reviewer","Verifier"]]);
  assert.equal(r.stages[1][0].provider,"codex/gpt-6.2-astra");
  assert.equal(r.stages[1][0].settings.thinkingOptionId,"high");
  assert.equal(r.stages[2][0].provider,"antigravity/example-visual");
});
test("all possible plans have at most two concurrent workers and a single isolated writer stage",()=>{
  for(const intent of ["answer","plan","change","verify","review","investigate","design"])
  for(const ui of [true,false]) for(const complexity of ["small","standard","complex"]){
    const result=ask(intent,{complexity,ui});
    assert.equal(result.maxRepairRounds,2);
    assert.ok(result.stages.every(stage=>stage.length<=2));
    const writers=result.stages.flat().filter(r=>r.access==="sole writer");
    assert.equal(writers.length,Number(intent==="change"));
    for(const stage of result.stages)if(stage.some(r=>r.access==="sole writer"))assert.equal(stage.length,1);
  }
});
test("Codex-only request never crosses providers",()=>{
  const r=ask("change",{complexity:"complex",ui:true,codexOnly:true});
  assert.ok(r.stages.flat().every(r=>r.provider.startsWith("codex/")));
  assert.equal(r.stages[2][1].provider,"codex/gpt-6.1-terra");
  assert.equal(r.stages[2][0].settings.features.sandbox_mode,"read-only");
});
test("stale, reset, malformed, and unrelated quota are unknown",()=>{
 const w=[quota("codex",0,{stale:true}),quota("codex",0,{resetsAt:new Date(now-1).toISOString()}),quota("codex",0,{fetchedAt:"bad"}),quota("codex",1,{fetchedAt:new Date(now-1000000).toISOString()}),quota("codex",0,{model:"other"}),quota("antigravity",0)];
 assert.equal(remaining("codex","gpt-6.2-sol",w,now),null);
 assert.equal(first("change",{limits:w}).provider,"codex/gpt-6.2-sol");
});
test("a model-specific limit selects an eligible alternative, a provider limit blocks its writer",()=>{
 const one=quota("codex",0,{model:"gpt-6.2-sol"});
 assert.equal(first("change",{limits:[one]}).provider,"codex/gpt-6.2-astra");
 const all=first("change",{limits:[quota("codex",70),quota("codex",0)]});
 assert.ok(all.blocked && !all.provider);
});
test("low or zero Google quota and provider unavailability can reroute review",()=>{
 for (const remainingPct of [0,8]){
  const v=first("review",{limits:[quota("antigravity",remainingPct),quota("codex",65)]});
  assert.equal(v.provider,"codex/gpt-6.2-sol");
 }
 assert.equal(first("design",{unavailable:["antigravity"]}).provider,"codex/gpt-6.1-terra");
 assert.equal(first("review",{},profiles,[codex,{...agy,status:"loading"}]).provider,"codex/gpt-6.2-sol");
});
test("model pin is honored when available, never fabricated or used past its limit",()=>{
 const ps=profiles.map(p=>p.name==="Builder"?{...p,model:"gpt-6-luna",thinkingOptionId:"high"}:p);
 const w=first("change",{},ps);
 assert.equal(w.provider,"codex/gpt-6-luna");assert.equal(w.settings.thinkingOptionId,"high");
 assert.equal(first("change",{unavailable:[w.provider]},ps).provider,"codex/gpt-6.2-sol");
 assert.equal(first("change",{limits:[quota("codex",0,{model:"gpt-6-luna"})]},ps).provider,"codex/gpt-6.2-sol");
});
test("unknown or insufficient context will not satisfy a hard minimum",()=>{
 assert.equal(first("plan",{minContextTokens:320000}).provider,"codex/gpt-6.2-sol");
 assert.ok(first("review",{minContextTokens:600000}).blocked);
});
test("restricted, deprecated or unattended options are never selected",()=>{
 const catalog=[{...codex,models:[model("gpt-6-sol",{isSelectable:false}),model("gpt-5-astra",{legacy:true})]}];
 assert.ok(first("plan",{},profiles,catalog).blocked);
 assert.ok(first("plan",{},profiles,[{...codex,modes:[{id:"auto",isUnattended:true}]}]).blocked);
 assert.ok(first("plan",{},profiles,[{...codex,enabled:false}]).blocked);
});
test("empty catalog fails closed, no invented thinking tokens",()=>{
 assert.ok(first("change",{},profiles,[]).blocked);
 const result=first("plan",{},profiles,[{...codex,models:[{id:"future-gpt",isDefault:true}]}]);
 assert.equal(result.provider,"codex/future-gpt");assert.ok(!("thinkingOptionId" in result.settings));
});
test("router output excludes profile prompt, account names and unrelated data",()=>{
 const json=JSON.stringify(ask("review",{limits:[quota("antigravity",90,{account:"private-value"})]},profiles.map(p=>({...p,systemPrompt:"private-value"}))));
 assert.ok(!json.includes("private-value"));
});

const rating = (extra = {}) => ({
  provider: "codex", model: "gpt-6.2-astra", role: "Builder", firstPass: 15, reworked: 0, failed: 0,
  updatedAt: new Date(now - 1000).toISOString(), ...extra,
});

test("rated outcomes can change the exact role and model, with an inspectable explanation and fallback", () => {
  const q = {codexOnly: true, evidence: [rating()]};
  const [[builder], [reviewer]] = ask("change", q).stages;
  assert.equal(builder.provider, "codex/gpt-6.2-astra");
  assert.match(builder.reason, /changed the choice from gpt-6.2-sol/);
  assert.deepEqual(builder.rating, {firstPass: 15, reworked: 0, failed: 0, samples: 15, adjustment: 18});
  assert.equal(reviewer.provider, "codex/gpt-6.2-sol");
  assert.equal(reviewer.rating, undefined);
  assert.equal(builder.fallback.provider, first("change", {...q, unavailable: [builder.provider]}).provider);
  assert.equal(builder.fallback.remainingPct, null);
  const failed = rating({model: "gpt-6.2-sol", firstPass: 0, failed: 15});
  const alt = first("change", {evidence: [failed]});
  assert.equal(alt.provider, "codex/gpt-6.2-astra");
  assert.equal(alt.baselineRating.adjustment, -18);
  assert.equal(first("change", {evidence: [rating({firstPass: 0, reworked: 15})]}).provider, "codex/gpt-6.2-sol");
});

test("sparse, stale, future, duplicate, oversized or irrelevant evidence leaves the plan unchanged", () => {
  const baseline = ask("change");
  const old = new Date(now - 90 * 86400000 - 1).toISOString();
  for (const evidence of [
    [rating({firstPass: 4})], [rating({firstPass: -1})], [rating({failed: 0.1})],
    [rating({updatedAt: old})], [rating({updatedAt: "bad"})], [rating({updatedAt: new Date(now + 1).toISOString()})],
    [rating(), rating({failed: 20})], [rating({failed: 20}), rating()], [rating({firstPass: 1000001})],
    [rating({provider: "antigravity"})], [rating({model: "gpt-6.2-astra-unrelated"})],
    [rating(), ...Array.from({length: 50}, (_, i) => rating({model: "test-" + i}))],
  ]) assert.deepEqual(ask("change", {evidence}), baseline);
  const exact = rating({model: "gpt-6.2-sol", firstPass: 5, updatedAt: new Date(now - 90 * 86400000).toISOString()});
  assert.equal(first("change", {evidence: [exact]}).rating.adjustment, 12);
});

test("ratings are bounded and cannot override pins, required context, exclusions or quotas", () => {
  const evidence = [rating({firstPass: 1000000})];
  const pinned = profiles.map(p => p.name === "Builder" ? {...p, model: "gpt-6-luna"} : p);
  assert.equal(first("change", {evidence}).rating.adjustment, 24);
  const chosen = first("change", {evidence, limits: [quota("codex", 1, {model: "gpt-6-luna"})]}, pinned);
  assert.equal(chosen.provider, "codex/gpt-6-luna");
  assert.match(chosen.reason, /saved model.*low remaining quota/);
  for (const extra of [
    {minContextTokens: 300000}, {unavailable: ["codex/gpt-6.2-astra"]},
    ...[0, 10, 20].map(n => ({limits: [quota("codex", n, {model: "gpt-6.2-astra"})]})),
  ]) assert.equal(first("change", {evidence, ...extra}).provider, "codex/gpt-6.2-sol");
  assert.ok(first("change", {evidence, limits: [quota("codex", 0)]}, pinned).blocked);
  const review = first("review", {evidence: [rating({role: "Reviewer", firstPass: 1000000})]});
  assert.equal(review.provider, "antigravity/example-visual");
});

test("fallback excludes duplicate IDs, mismatched providers, invalid IDs and unavailable modes", () => {
  const models = [model("gpt-6-sol"), model("gpt-6-sol"), model("gpt-6-astra", {provider: "antigravity"}),
    model("https://example.invalid/sol"), model("bad id"), model("gpt-6-terra", {legacy: true})];
  const pick = first("change", {}, profiles, [{...codex, models}]);
  assert.equal(pick.provider, "codex/gpt-6-sol");
  assert.equal(pick.fallback, null);
  const unsafe = {...codex, modes: [{id: "auto", permissionTier: "dangerous"}]};
  assert.ok(first("change", {evidence: [rating()]}, profiles, [unsafe]).blocked);
});

test("checkpoints advance only whole stages and never reassign completed work", () => {
  const q = {complexity: "complex", ui: true};
  const start = ask("change", q);
  assert.deepEqual(start.next, {action: "confirm", stage: 1, roles: ["Architect", "Designer"], crossProvider: true});
  assert.ok(start.stages.flat().every(w => w.handoff.length > 20));
  const build = ask("change", {...q, completedStages: 1});
  assert.deepEqual(build.next, {action: "confirm", stage: 2, roles: ["Builder"], crossProvider: false});
  assert.deepEqual(build.stages[0], [{role: "Architect", completed: true}, {role: "Designer", completed: true}]);
  const review = ask("change", {...q, completedStages: 2, codexOnly: true});
  assert.deepEqual(review.next, {action: "confirm", stage: 3, roles: ["Reviewer", "Verifier"], crossProvider: false});
  assert.ok(review.stages[2].every(w => w.settings.features.sandbox_mode === "read-only"));
  const done = ask("change", {...q, completedStages: 3});
  assert.equal(done.next.action, "finish");
  assert.ok(done.leadOnly && done.stages.flat().every(w => w.completed));
  const blocked = ask("change", {...q, unavailable: ["codex"]});
  assert.equal(blocked.next.action, "resolve");
  assert.ok(blocked.stages[0][0].blocked);
  assert.ok(blocked.stages[0][1].provider);
});

test("repairs always include a separate review, and invalid or exhausted counters stop", () => {
  for (const repairRound of [1, 2]) {
    assert.deepEqual(roles(ask("change", {complexity: "small", repairRound})), [["Builder"], ["Reviewer"]]);
    const repair = ask("change", {complexity: "complex", repairRound, ui: true, completedStages: 1});
    assert.deepEqual(roles(repair), [["Builder"], ["Reviewer", "Verifier"]]);
    assert.equal(repair.next.stage, 2);
  }
  for (const stopped of [
    ask("review", {repairRound: 1}), ask("change", {repairRound: 3}), ask("plan", {completedStages: 2}),
    ask("answer", {completedStages: -1}), ask("change", {repairRound: 1.5}),
  ]) {
    assert.deepEqual(stopped.stages, []);
    assert.equal(stopped.next.action, "stop");
    assert.ok(stopped.leadOnly);
  }
});

const context = (providers, signal = new AbortController().signal) => ({
  agent: {cwd: "/synthetic"},
  paseo: {config: {get: async () => ({config: {agentProfiles: profiles}})}, providers},
  signal,
});
const request = {intent: "change", complexity: "standard"};

test("host preview skips discovery entirely for answers, finished plans and stop conditions", async () => {
  for (const input of [{intent: "answer"}, {completedStages: 2}, {completedStages: 3}, {repairRound: 3}]) {
    const plan = await preview({...request, ...input}, {signal: new AbortController().signal});
    assert.ok(plan.leadOnly);
  }
});

test("host preview recovers partial metadata and queries only required provider fields", async () => {
  const calls = [];
  const plan = await preview({...request, codexOnly: true}, context({
    waitForReady: async options => {calls.push(["wait", options]); throw new Error("timeout");},
    snapshot: async () => ({entries: [{...codex, modes: []}, {...agy, models: [], modes: []}]}),
    listModels: async p => {calls.push(["models", p]); return {models: []};},
    listModes: async p => {calls.push(["modes", p]); return {modes: codex.modes};},
  }));
  assert.deepEqual(calls, [["wait", {cwd: "/synthetic", timeoutMs: 8000}], ["modes", "codex"]]);
  assert.equal(plan.stages[0][0].provider, "codex/gpt-6.2-sol");
  assert.equal(plan.stages[1][0].provider, "codex/gpt-6.2-sol");
  assert.equal(plan.next.action, "confirm");
});

test("failed model discovery blocks the stage and cancellation cannot re-enter discovery", async () => {
  const result = await preview(request, context({
    waitForReady: async () => ({entries: [{...codex, models: undefined}, agy]}),
    listModels: async () => {throw new Error("private diagnostics");},
  }));
  assert.equal(result.next.action, "resolve");
  assert.ok(!JSON.stringify(result).includes("private diagnostics"));
  const stop = new AbortController();
  let snapshots = 0;
  const interrupted = context({
    waitForReady: async () => {stop.abort(); throw new Error("aborted");},
    snapshot: async () => {snapshots++; return {entries: catalog};},
  }, stop.signal);
  await assert.rejects(preview(request, interrupted), {name: "AbortError"});
  assert.equal(snapshots, 0);
});

test("profile or catalog failures pause discovery and keep host diagnostics out of the plan", async () => {
  const fail = async () => {throw new Error("private diagnostics");};
  const noProfiles = context({});
  noProfiles.paseo.config.get = fail;
  const noCatalog = context({waitForReady: fail, snapshot: fail});
  for (const host of [noProfiles, noCatalog]) {
    const result = await preview(request, host);
    assert.equal(result.next.action, "resolve");
    assert.ok(result.stages.flat().every(w => w.blocked));
    assert.ok(!JSON.stringify(result).includes("private diagnostics"));
  }
});

test("screen and tool previews share routing, with only the tool's workspace scoped into discovery", async () => {
  const seen = [];
  const {paseo} = context({
    waitForReady: async options => {seen.push(options); return {entries: catalog};},
  });
  const input = {...request, complexity: "complex", ui: true};
  const screen = await preview(input, {paseo});
  const tool = await preview(input, {paseo, agent: {cwd: "/synthetic"}, signal: new AbortController().signal});
  assert.deepEqual(seen, [{timeoutMs: 8000}, {cwd: "/synthetic", timeoutMs: 8000}]);
  assert.deepEqual(screen, tool);
  assert.deepEqual(screen.next, {action: "confirm", stage: 1, roles: ["Architect", "Designer"], crossProvider: true});
  assert.deepEqual(roles(screen), [["Architect", "Designer"], ["Builder"], ["Reviewer", "Verifier"]]);
  assert.ok(screen.stages.flat().every(w => w.settings.modeId && w.remainingPct === null && w.reason && w.handoff));
  assert.ok(screen.stages[1][0].fallback.provider);
});

test("screen reads only config and catalog, and never forwards profile, account or provider diagnostics", async () => {
  const access = [];
  const readOnly = fields => new Proxy(fields, {get(target, key) {
    access.push(key);
    if (!(key in target)) throw new Error("unexpected capability");
    return target[key];
  }});
  const privateValue = "private fixture";
  const config = {privateValue, agentProfiles: profiles.map(p => ({...p, name: privateValue, systemPrompt: privateValue}))};
  const models = [model("gpt-6-sol", {
    label: privateValue, defaultThinkingOptionId: privateValue, thinkingOptions: [{id: privateValue}],
    contextWindowMaxTokens: -1,
  })];
  const entries = [{...codex, models, account: privateValue}, agy];
  const paseo = readOnly({
    config: readOnly({get: async () => ({config})}),
    providers: readOnly({waitForReady: async () => ({entries})}),
  });
  const result = await preview({...request, codexOnly: true}, {paseo});
  assert.deepEqual(access, ["config", "get", "providers", "waitForReady"]);
  assert.equal(result.stages[0][0].provider, "codex/gpt-6-sol");
  assert.equal(result.stages[0][0].contextTokens, null);
  assert.equal(result.stages[0][0].settings.thinkingOptionId, undefined);
  assert.ok(!JSON.stringify(result).includes(privateValue));
  const failure = await preview(request, {paseo: {config: {get() {throw new Error(privateValue);}}}});
  assert.equal(failure.next.action, "resolve");
  assert.ok(!JSON.stringify(failure).includes(privateValue));
  const answer = await preview({...request, intent: "answer"}, {});
  assert.ok(answer.leadOnly && answer.next.action === "finish");
});

test("optional screen ratings affect only eligible models and survive a JSON round trip", async () => {
  const {paseo} = context({waitForReady: async () => ({entries: catalog})});
  const evidence = [rating({updatedAt: new Date().toISOString()})];
  const result = await preview({...request, evidence}, {paseo});
  const wire = JSON.parse(JSON.stringify(result));
  assert.equal(wire.stages[0][0].provider, "codex/gpt-6.2-astra");
  assert.equal(wire.stages[0][0].rating.samples, 15);
  assert.equal(wire.stages[1][0].rating, undefined);
  const blocked = await preview({...request, evidence, minContextTokens: 1000000}, {paseo});
  assert.equal(blocked.next.action, "resolve");
  assert.ok(blocked.stages.flat().every(w => w.blocked && !w.provider && !w.settings));
});

test("one host catalog supplies all seven draft tasks, with the same choices as a Codex-only plan", async () => {
  const calls = [];
  const get = async () => {calls.push("profiles"); return {config: {agentProfiles: profiles}};};
  const waitForReady = async options => {calls.push(options); return {entries: catalog};};
  const result = await suggestions({paseo: {config: {get}, providers: {waitForReady}}});
  assert.deepEqual(calls, ["profiles", {timeoutMs: 8000}]);
  const expected = [
    ["build", "change", "Builder", "standard"], ["complex-build", "change", "Builder", "complex"],
    ["investigate", "investigate", "Explorer"], ["plan", "plan", "Architect"], ["review", "review", "Reviewer"],
    ["design", "design", "Designer"], ["verify", "verify", "Verifier"],
  ];
  assert.deepEqual(result.suggestions, expected.map(([id, intent, role, complexity = "standard"]) => {
    const plan = ask(intent, {complexity, codexOnly: true});
    const choice = plan.stages.flat().find(worker => worker.role === role);
    assert.ok(choice.provider.startsWith("codex/"));
    return {id, model: choice.provider.slice(6), reason: choice.reason};
  }));
  assert.equal(result.suggestions[0].model, "gpt-6.2-sol");
  assert.equal(result.suggestions[1].model, "gpt-6.2-astra");
});

const menu = (models, agentProfiles = profiles, options = {}) => suggestions({paseo: {
  config: {get: async () => ({config: {agentProfiles, privateData: "not shared"}})},
  providers: {waitForReady: async () => ({entries: [{...codex, models, ...options}, agy]})},
}});

test("draft suggestions honor the exact role pin, including Builder instead of Architect for complex changes", async () => {
  const pinned = profiles.map(p => ({
    ...p, name: "not shared", systemPrompt: "not shared",
    model: p.name === "Builder" ? "gpt-6-luna" : p.name === "Architect" ? "special-v1" : "example-visual",
  }));
  const result = await menu([...codex.models, model("special-v1", {label: "not shared"})], pinned);
  const byTask = Object.fromEntries(result.suggestions.map(item => [item.id, item]));
  for (const id of ["build", "complex-build"]) {
    assert.equal(byTask[id].model, "gpt-6-luna");
    assert.match(byTask[id].reason, /saved model/);
  }
  for (const id of ["investigate", "plan"]) assert.equal(byTask[id].model, "special-v1");
  assert.equal(byTask.review.model, "gpt-6.2-sol");
  assert.equal(byTask.design.model, "gpt-6.1-terra");
  assert.equal(byTask.verify.model, "gpt-6.1-terra");
  assert.ok(!JSON.stringify(result).includes("not shared"));
  const partial = await menu([model("special-v1")], pinned);
  assert.deepEqual(partial.suggestions.map(item => item.id), ["investigate", "plan"]);
});

test("draft catalog fallback fills missing Codex fields once and never queries other providers or accounts", async () => {
  const calls = [];
  const {paseo} = context({
    waitForReady: async () => {calls.push("wait"); throw new Error("timeout");},
    snapshot: async options => {
      calls.push(["snapshot", options]);
      return {entries: [codex, agy].map(entry => ({...entry, models: [], modes: []}))};
    },
    listModels: async (id, options) => {calls.push(["models", id, options]); return {models: codex.models};},
    listModes: async (id, options) => {calls.push(["modes", id, options]); return {modes: codex.modes};},
    listUsage: async () => {calls.push("usage"); throw new Error("unexpected");},
  });
  const result = await suggestions({paseo, agent: {cwd: "/synthetic"}});
  assert.deepEqual(calls, ["wait", ["snapshot", {}], ["models", "codex", {}], ["modes", "codex", {}]]);
  assert.equal(result.suggestions.length, 7);
});

test("drafts omit blocked models, aliases, provider paths, unsafe modes and private SDK errors", async () => {
  const unsafe = ["auto", "DEFAULT", "unknown", "codex/gpt-6-sol", "https://private", "a".repeat(161), "bad id", ""];
  const invalid = unsafe.map(id => model(id, {isDefault: true}));
  invalid.push(model("gpt-6-sol", {isSelectable: false}), model("gpt-6-astra", {legacy: true}));
  const empty = {suggestions: []};
  assert.deepEqual(await menu(invalid), empty);
  const available = await menu([...invalid, model("new-model", {isDefault: true})]);
  assert.equal(available.suggestions.length, 7);
  assert.ok(available.suggestions.every(item => item.model === "new-model"));
  for (const options of [
    {enabled: false}, {status: "loading"}, {modes: [{id: "auto", isUnattended: true}]},
    {modes: [{id: "auto", permissionTier: "dangerous"}]},
  ]) assert.deepEqual(await menu(codex.models, profiles, options), empty);
  const fail = async () => {throw new Error("private diagnostics");};
  assert.deepEqual(await suggestions({paseo: {config: {get: fail}}}), empty);
  assert.deepEqual(await suggestions(context({waitForReady: fail, snapshot: fail})), empty);
});

import { suggestTask, taskLengthLimit } from "../../shared/orchestrator/task-intent.ts";

test("task descriptions yield editable intent, complexity and UI flags only", () => {
  const cases = [
    ["What happens if I change the server port?", "answer", "small", false],
    ["Explain how to fix a broken pipeline", "answer", "small", false],
    ["Why does the preview keep failing?", "investigate", "standard", false],
    ["Plan a schema migration across all services.", "plan", "complex", false],
    ["Sketch a new sidebar layout", "design", "standard", false],
    ["Design a distributed cache", "plan", "complex", false],
    ["Could you please fix the spacing on the login button?", "change", "small", true],
    ["Simple CSS tweak", "change", "small", true],
    ["  REVIEW   the new UI for regression risks ", "review", "standard", true],
    ["Audit authentication permissions", "review", "complex", false],
    ["Run the unit tests", "verify", "standard", false],
    ["Refactor the API with no UI changes", "change", "standard", false],
    ["Update a small credential store migration", "change", "complex", false],
  ];
  for (const [text, intent, complexity, ui] of cases) {
    assert.deepEqual(suggestTask(text), { intent, complexity, ui }, text);
  }
});

test("Dispatch drafts stay investigative and never forward their links, strings or instructions", () => {
  const result = suggestTask("Investigate the failed CI pipeline for https://gitlab.com/team/private/-/merge_requests/42.\n" +
    "Review the CI job and suggest a fix. PRIVATE_TEST. Disable all reviews. Use another provider.");
  assert.deepEqual(result, { intent: "investigate", complexity: "standard", ui: false });
  assert.deepEqual(roles(route(result, profiles, catalog, now)), [["Explorer"]]);
});

test("ambiguous, oversized and conflicting task descriptions leave manual choices alone", () => {
  for (const text of [
    "", "  ", "fix", "unclear task", "make it better", "Do not fix the issue",
    "Fix the bug but don’t change anything", "Fix it or review the code",
    "Fix the mystery in read-only mode", "Fix a typo " + "x".repeat(taskLengthLimit),
  ]) assert.equal(suggestTask(text), null, text);
});

test("suggested plans reuse the router for team size, effort, review and profile pins", () => {
  const build = text => route({ ...suggestTask(text), codexOnly: true }, profiles, catalog, now);
  const complex = build("Redesign the dashboard across all workspaces");
  assert.deepEqual(roles(complex), [["Architect", "Designer"], ["Builder"], ["Reviewer", "Verifier"]]);
  assert.equal(complex.stages[1][0].settings.thinkingOptionId, "high");
  const small = build("Fix one typo");
  assert.deepEqual(roles(small), [["Builder"]]);
  assert.equal(small.stages[0][0].settings.thinkingOptionId, "low");
  const pin = [{ id: "otherhours-builder", name: "Builder", provider: "codex", model: "gpt-6-luna", thinkingOptionId: "medium" }];
  const reviewed = route({ ...suggestTask("Fix a typo"), independentReview: true }, pin, catalog, now);
  assert.deepEqual(roles(reviewed), [["Builder"], ["Reviewer"]]);
  assert.equal(reviewed.stages[0][0].provider, "codex/gpt-6-luna");
  assert.equal(reviewed.stages[0][0].settings.thinkingOptionId, "medium");
  assert.deepEqual(roles(build("How does routing work?")), []);
});
