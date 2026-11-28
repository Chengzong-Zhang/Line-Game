// Narrow supplemental audit: legal full-history replay and real terminal area only.
// It does not validate policy choices and cannot replace the frozen full verifier.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { atomic, readChecked, canonical, sha256, exists } from "./three-player-arena-lib.mjs";
import { engineFor, apply, outcome } from "./hex-posttrain-core.mjs";
import { arenaSpecs, arenaSummary, validateProtocol } from "./hex-distill-v3-final-protocol.mjs";
const root=process.cwd(), base=resolve(root,"local_artifacts/hex-player-distill-v3"), source=resolve(base,"final-checkout-recovery-20261021-r1");
const output=resolve(base,"terminal-results-audit-20261021-r1"), started=Date.now();
const cp=await readChecked(resolve(source,"checkpoint.json")); assert.equal(cp.phase,"complete");
assert.equal(sha256(canonical(cp.identityData)),cp.identity);
for(const [p,h] of Object.entries(cp.identityData.sources)) assert.equal(sha256(await readFile(resolve(root,p))),h,p);
const config=validateProtocol(cp.config), specs=arenaSpecs(config);
assert.deepEqual(specs.map(s=>s.id).sort(),cp.games.map(g=>g.id).sort());
const budget=JSON.parse(await readFile(resolve(base,"campaign-budget-v2.json")));
const deadline=Math.min(started+30000,budget.deadlineEpochMs-3000); assert.ok(deadline>started);
const identity=sha256(canonical({source:cp.identity,verifier:sha256(await readFile(fileURLToPath(import.meta.url)))}));
await mkdir(output,{recursive:true});
const state=await exists(resolve(output,"checkpoint.json"))?await readChecked(resolve(output,"checkpoint.json")):{identity,checked:[]};
assert.equal(state.identity,identity); assert.equal(new Set(state.checked.map(g=>g.id)).size,state.checked.length);
const games=[];
for(const spec of specs){
  const game=await readChecked(resolve(source,"games",`${spec.id}.json`));
  assert.equal(game.identity,cp.identity); assert.equal(game.integrity,cp.games.find(g=>g.id===spec.id).integrity);
  for(const [k,v] of Object.entries(spec)) assert.deepEqual(game[k],v);
  games.push(game);
  const prior=state.checked.find(g=>g.id===spec.id);
  if(prior){assert.equal(prior.gameIntegrity,game.integrity);continue;}
  if(Date.now()>=deadline || await exists(resolve(output,"PAUSE")) || await exists(resolve(output,"STOP"))){console.log(JSON.stringify({status:"INCOMPLETE",checked:state.checked.length}));process.exitCode=75;break;}
  const engine=engineFor(spec);
  for(const action of game.actions) apply(engine,action);
  assert.equal(game.terminal,true); assert.equal(engine.gameOver,true); assert.deepEqual(outcome(engine),game.outcome);
  state.checked.push({id:spec.id,gameIntegrity:game.integrity,actions:game.actions.length}); await atomic(resolve(output,"checkpoint.json"),state);
}
if(state.checked.length===specs.length){
  const summary=await readChecked(resolve(source,"summary.json")); assert.equal(summary.identity,cp.identity); assert.equal(summary.integrity,cp.summaryIntegrity);
  for(const [k,v] of Object.entries(arenaSummary(games,config))) assert.deepEqual(summary[k],v);
  const report={status:"PASS_TERMINAL_AND_SUMMARY_ONLY",sourceIdentity:cp.identity,identity,games:state.checked.length,
    actions:state.checked.reduce((s,g)=>s+g.actions,0),scope:"Every action legal under full history, forced passes, true terminal discrete area, paired bootstrap summary; policy choices NOT checked",
    fullPolicyVerification:false,summarySha256:sha256(await readFile(resolve(source,"summary.json"))),completedEpochMs:Date.now(),
    command:"node web/tools/audit-hex-v3-terminal-results.mjs"};
  assert.ok(report.completedEpochMs<=budget.deadlineEpochMs);
  await writeFile(resolve(root,"docs/verification/hex-ai-distill-v3/TERMINAL_SUMMARY_AUDIT.json"),`${JSON.stringify(report,null,2)}\n`,{flag:"wx"});
  console.log(JSON.stringify(report));
}
