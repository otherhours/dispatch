import test from "node:test";
import assert from "node:assert/strict";
import { route, remaining } from "./server/router.ts";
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
