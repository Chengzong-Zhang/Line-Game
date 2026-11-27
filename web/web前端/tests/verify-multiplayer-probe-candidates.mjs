import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { GameEngine } from "../GameEngine.js";
import { saveState, restoreState } from "../AIEngine.js";
import { fastPolicyCandidates, isolatedSearchEngine, multiplayerMetrics, multiplayerMoveFeatures } from "../MultiplayerSearch.js";
import { FastMultiplayerPolicy } from "../MultiplayerRuntime.js";
import { MultiplayerRolloutAI } from "../MultiplayerRollout.js";
import { probePolicyCandidates, visitProbePolicyCandidates, ProbeFastMultiplayerPolicy } from "../../tools/experiments/MultiplayerProbeCandidates.mjs";
import { MultiplayerProbeRolloutAI } from "../../tools/experiments/MultiplayerProbeRollout.generated.mjs";

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const names = ["../GameEngine.js", "../AIEngine.js", "../MultiplayerSearch.js", "../MultiplayerRuntime.js", "../MultiplayerRollout.js",
  "../../tools/experiments/MultiplayerProbeCandidates.mjs", "../../tools/experiments/MultiplayerProbeRollout.generated.mjs",
  "../../tools/experiments/generate-probe-rollout.mjs", "./verify-multiplayer-probe-candidates.mjs"];
const sourceHashes = Object.fromEntries(await Promise.all(names.map(async file => [file, sha(await readFile(new URL(file,import.meta.url)))])));
const weights = { weights:[1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature:1 };
const zero = { weights:Array(16).fill(0),temperature:1 };
const key = point => point.join(",");
const capture = engine => ({ references:Object.entries(engine), values:Object.fromEntries(Object.entries(engine)
  .filter(([,value])=>typeof value!=="function").map(([name,value])=>[name,structuredClone(value)])) });
const unchanged=(engine,before)=>{
  assert.deepEqual(Object.keys(engine),before.references.map(([name])=>name));
  for(const [name,value]of before.references)assert.equal(engine[name],value,`Caller property reference: ${name}`);
  assert.deepEqual(capture(engine).values,before.values,"Caller nested state/cache changed");
};
const fixtures=[];
for(const players of [3,4,5,6]) {
  const engine=new GameEngine({playerCount:players,gridSize:5,rulesVersion:"territory-v2",deferTerritoryUpdates:true});
  engine._isReplayingBatch=true;
  const actions=[];
  for(let turn=0;turn<=24&&!engine.gameOver;turn++) {
    const legal=engine.getLegalMoves();
    const attacks=legal.filter(move=>move.isAttack);
    if([0,4,8,12,20,24].includes(turn)||attacks.length&&!fixtures.some(f=>f.players===players&&f.hasAttack))
      fixtures.push({players,turn,hasAttack:attacks.length>0,actions:[...actions],engine:isolatedSearchEngine(engine)});
    if(turn===24)break;
    const selected=(attacks.length?attacks:legal)[(players+turn*7)%Math.max(1,(attacks.length?attacks:legal).length)]?.point??null;
    assert.ok((selected===null?engine.skipTurn():engine.playMove(selected)).success);
    actions.push(selected);
  }
}
const rows=[],superko=[],rollouts=[];
let comparedFeatures=0,attackCandidates=0;
for(const fixture of fixtures) {
  const engine=fixture.engine, legal=engine.getLegalMoves(), before=capture(engine);
  const expected=fastPolicyCandidates(engine), diagnostics={},actual=probePolicyCandidates(engine,engine.currentPlayer,{diagnostics});
  assert.deepEqual(actual,expected,"Every ordered candidate and 16-dimensional feature must be bit-identical");
  assert.deepEqual(actual.map(m=>key(m.point)).sort(),legal.map(m=>key(m.point)).sort(),"Canonical legal set is complete");
  assert.equal(diagnostics.legalCandidates,actual.length);assert.equal(diagnostics.sampledLegalPositions,actual.length);
  assert.equal(diagnostics.hashOrderEnumerations,1);assert.equal(diagnostics.nodeEnumerations,1);
  for(const spec of [weights,zero])for(const topN of [1,5,Infinity])
    assert.deepEqual(new ProbeFastMultiplayerPolicy(spec).getTopMoves(engine,engine.currentPlayer,topN),
      new FastMultiplayerPolicy(spec).getTopMoves(engine,engine.currentPlayer,topN),"Scores, ties, ranks, priors and topN match");
  unchanged(engine,before);comparedFeatures+=actual.length*16;attackCandidates+=legal.filter(m=>m.isAttack).length;
  rows.push({players:fixture.players,turn:fixture.turn,actions:fixture.actions,legal:actual.length,attacks:legal.filter(m=>m.isAttack).length,diagnostics});

  if(legal.length&&[0,8].includes(fixture.turn)) {
    const chosen=legal.find(m=>m.isAttack)??legal[0], changed=isolatedSearchEngine(engine), next=isolatedSearchEngine(engine);
    next._checkAndAutoSkip=()=>{};
    assert.ok(next.playMove(chosen.point).success);
    const futureHash=next._computeStateHash(next.currentPlayer);
    changed.historyHashes.add(futureHash);
    assert.equal(changed._evaluateMove(chosen.point).reason,"SUPERKO_VIOLATION");
    const prior=capture(changed), diag={}, old=fastPolicyCandidates(changed), candidate=probePolicyCandidates(changed,changed.currentPlayer,{diagnostics:diag});
    assert.deepEqual(candidate,old);assert.ok(candidate.every(m=>key(m.point)!==key(chosen.point)));
    assert.ok(diag.superkoRejected>=1);assert.equal(diag.sampledLegalPositions,candidate.length);unchanged(changed,prior);
    superko.push({players:fixture.players,turn:fixture.turn,forbidden:chosen.point,hashSha256:sha(futureHash),rejections:diag.superkoRejected});
  }
  if(fixture.turn===0||fixture.turn===8)for(const anytime of [false,true]) {
    const options={basePolicy:weights,responsePolicies:[weights,zero],timeMs:Infinity,rolloutPlies:[0,2],
      publishCompletedComparisons:anytime,traceComparisons:true};
    const original=new MultiplayerRolloutAI({...options,fallbackPolicy:new FastMultiplayerPolicy(weights)});
    const candidate=new MultiplayerProbeRolloutAI({...options,fallbackPolicy:new ProbeFastMultiplayerPolicy(weights)});
    assert.deepEqual(candidate.getTopMoves(engine,engine.currentPlayer,1000),original.getTopMoves(engine,engine.currentPlayer,1000),
      "Complete rollout decisions and every root score match");
    for(const field of ["completedPhases","anytimePhases","policyCandidates","simulatedActions","canonicalScoreCalls","canonicalCacheHits",
      "completedRootComparisons","acceptedPartialImprovements","usedFallback","legalRoots"])
      assert.deepEqual(candidate.lastSearch[field],original.lastSearch[field],`Complete rollout work/selection unchanged: ${field}`);
    unchanged(engine,before);rollouts.push({players:fixture.players,turn:fixture.turn,anytime,roots:candidate.lastSearch.legalRoots});
  }
}
assert.ok(attackCandidates>0,"Real attacks must be covered");assert.ok(superko.length>=4);

const recovery=[];
for(const fixture of fixtures.filter(f=>f.turn===0)) {
  const source=fixture.engine;source.getLegalMoves();const before=capture(source), expected=probePolicyCandidates(source);
  let privateEngine;
  const marker=new Error("Injected post-legal feature failure");
  assert.throws(()=>probePolicyCandidates(source,source.currentPlayer,{featureReader(engine){privateEngine=engine;throw marker;}}),error=>error===marker);
  assert.ok(privateEngine);assert.equal(Object.hasOwn(privateEngine,"_computeStateHash"),false);
  assert.deepEqual(saveState(privateEngine),saveState(source),"Native finally restores post-probe board/history/turn on feature exception");
  unchanged(source,before);assert.deepEqual(probePolicyCandidates(source),expected);

  const owned=isolatedSearchEngine(source), originalHash=owned._computeStateHash;
  const installed=function(...args){return originalHash.apply(this,args);};
  Object.defineProperty(owned,"_computeStateHash",{value:installed,writable:true,configurable:true,enumerable:false});
  const descriptor=Object.getOwnPropertyDescriptor(owned,"_computeStateHash"), saved=saveState(owned);
  assert.throws(()=>visitProbePolicyCandidates(owned,owned.currentPlayer,()=>{}, {featureReader(){throw marker;}}),error=>error===marker);
  assert.deepEqual(Object.getOwnPropertyDescriptor(owned,"_computeStateHash"),descriptor);
  assert.deepEqual(saveState(owned),saved);
  assert.throws(()=>visitProbePolicyCandidates(owned,owned.currentPlayer,()=>{}, {beforeCandidate(){throw marker;}}),error=>error===marker);
  assert.deepEqual(Object.getOwnPropertyDescriptor(owned,"_computeStateHash"),descriptor);
  assert.deepEqual(saveState(owned),saved);unchanged(source,before);
  recovery.push({players:fixture.players,featureExceptionPreserved:true,descriptorRestored:true,boundaryInterruptionPreserved:true,
    allSourceReferencesAndCachesPreserved:true,followingEnumerationMatches:true});
}
for(const [file,digest]of Object.entries(sourceHashes))assert.equal(sha(await readFile(new URL(file,import.meta.url))),digest);
const report={status:"PASS_ISOLATED_NATIVE_PROBE_CANDIDATE_EQUIVALENCE",sourceHashes,rows,superko,rollouts,recovery,
  totals:{positions:rows.length,featureScalars:comparedFeatures,attackCandidates,superkoStates:superko.length,rolloutComparisons:rollouts.length},
  command:[process.execPath,...process.argv.slice(1)],boundaries:["Small deterministic correctness fixtures, not performance or playing-strength evidence.",
    "Superko edge cases append the exact candidate post-state hash to history; no rule or candidate is weakened.",
    "Production GameEngine/Search/Runtime/Worker are unchanged. Generated rollout changes only candidate enumeration."]};
assert.ok(process.argv[2]);await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify({status:report.status,totals:report.totals,recovery:recovery.length}));
