import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { GameEngine } from "../GameEngine.js";
import { saveState } from "../AIEngine.js";
import { MultiplayerRolloutAI } from "../MultiplayerRollout.js";
import { MultiplayerAnytimeRolloutAI } from "../../tools/experiments/MultiplayerAnytimeRollout.mjs";
import { FastMultiplayerPolicy, loadMultiplayerRuntime } from "../MultiplayerRuntime.js";



const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const base = { weights: [1,4,.1,0,1,0,3,2,1,3,5,-1,1,.3,.2,0], temperature: 1 };
const responses = [base, { weights: [3,1,.2,1,0,0,8,4,1,1,2,0,.4,1,0,0], temperature: 1 }];
const names = ["GameEngine.js", "AIEngine.js", "MultiplayerSearch.js", "MultiplayerRollout.js", "MultiplayerRuntime.js",
  "MultiplayerUltimateAdmission.js", "MultiplayerModel.js", "assets/research-ai/multiplayer-v1/manifest.json", "assets/research-ai/multiplayer-v1/multiplayer-ultimate-v1.f32"];
const sourceHashes = Object.fromEntries(await Promise.all(names.map(async name => [name, sha(await readFile(new URL(`../${name}`, import.meta.url)))])));
const frozenPath = process.argv[2], outputPath = process.argv[3];
assert.ok(frozenPath && outputPath, "Pass frozen v3 Rollout source and new receipt path");
const frozen = await readFile(frozenPath);
assert.equal(sha(frozen), "95afdcabfe421e1ca372d2e4dfa35546b9d2e1583692d09c5fb9d0adf721b329");
// Keep the exact old scheduler but bind its imports to the same current Engine,
// state helpers and scoring code. This isolates integration from Engine changes.
const rebound = frozen.toString().replace(/from "\.\/(.*?)"/g, (_, name) => `from ${JSON.stringify(new URL(`../${name}`, import.meta.url).href)}`);
const { MultiplayerRolloutAI: FrozenRolloutAI } = await import(`data:text/javascript;base64,${Buffer.from(rebound).toString("base64")}`);
function fresh(players, prefix) {
  const engine = new GameEngine({ playerCount: players, gridSize: 5, rulesVersion: "territory-v2", deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  for (let i=0;i<prefix&&!engine.gameOver;i++) {
    const moves=engine.getLegalMoves(), point=moves[(i*7+players)%Math.max(1,moves.length)]?.point??null;
    assert.ok((point===null?engine.skipTurn():engine.playMove(point)).success);
  }
  return engine;
}
const comparisons=[];
for(const players of [3,4,5,6]) for(const prefix of [0,6]) {
  const engine=fresh(players,prefix);if(engine.gameOver)continue;
  const before=saveState(engine), roots=engine.getLegalMoves();
  for(const fallback of ["supplied","linear-policy"]) for(const nodeBudget of [1,30,Infinity]) {
    const options={basePolicy:base,responsePolicies:responses,rolloutPlies:[0,2],timeMs:Infinity,nodeBudget,
      rootPriors:new Map(roots.map((m,i)=>[m.point.join(","),i])),traceComparisons:true,
      ...(fallback==="supplied"?{fallbackMove:{type:"pass",point:null,score:123}}:{fallbackPolicy:new FastMultiplayerPolicy(base)})};
    const old=new FrozenRolloutAI(options), live=new MultiplayerRolloutAI(options);
    const expected=old.getTopMoves(engine,engine.currentPlayer,1000),actual=live.getTopMoves(engine,engine.currentPlayer,1000);
    assert.deepEqual(actual,expected,"Default/Hard action rows remain identical to frozen scheduler");
    assert.deepEqual(live.lastSearch.completedPhases,old.lastSearch.completedPhases);
    for(const field of ["policyCandidates","simulatedActions","evaluatedLeaves","canonicalScoreCalls","canonicalCacheHits","usedFallback","timedOut"])
      assert.equal(live.lastSearch[field],old.lastSearch[field],`Default scheduler statistic: ${field}`);
    assert.equal(live.lastSearch.publicationMode,"complete-phase");
    assert.equal(live.lastSearch.completedRootComparisons,0);
    const experiment=new MultiplayerAnytimeRolloutAI(options), integrated=new MultiplayerRolloutAI({...options,publishCompletedComparisons:true});
    assert.deepEqual(integrated.getTopMoves(engine,engine.currentPlayer,1000),experiment.getTopMoves(engine,engine.currentPlayer,1000),
      "Integrated anytime action rows match isolated reviewed experiment");
    for(const field of ["completedPhases","anytimePhases","completedRootComparisons","acceptedPartialImprovements","partialPhasePublished",
      "partialRootDiscarded","policyCandidates","simulatedActions","evaluatedLeaves","usedFallback","timedOut"])
      assert.deepEqual(integrated.lastSearch[field],experiment.lastSearch[field],`Anytime scheduler statistic: ${field}`);
    assert.deepEqual(saveState(engine),before);
    comparisons.push({players,prefix,fallback,nodeBudget:Number.isFinite(nodeBudget)?nodeBudget:"unlimited",roots:live.lastSearch.legalRoots,
      defaultMatchesFrozen:true,anytimeMatchesExperiment:true});
  }
}

const fetchOriginal=globalThis.fetch;
globalThis.fetch=async input=>new Response(await readFile(fileURLToPath(input instanceof URL?input:new URL(input))));
const admissionChecks=[];
try {
  for(const players of [3,4,5,6]) {
    const engine=fresh(players,0),before=saveState(engine);
    // Research fallback behavior belongs to frozen isolated runtimes. The
    // current product route refuses this model before inference.
    await assert.rejects(loadMultiplayerRuntime("multiplayer-ultimate-v1",engine),error=>error.code==="ULTIMATE_NOT_QUALIFIED");
    assert.deepEqual(saveState(engine),before);
    admissionChecks.push({players,unqualifiedUltimateRejected:true,stateUnchanged:true});
  }
} finally {globalThis.fetch=fetchOriginal;}
for(const [name,digest]of Object.entries(sourceHashes))assert.equal(sha(await readFile(new URL(`../${name}`,import.meta.url))),digest);
const result={status:"PASS_MULTIPLAYER_V4_INTEGRATION",sourceHashes,frozenRolloutSha256:sha(frozen),
  experimentSha256:sha(await readFile(new URL("../../tools/experiments/MultiplayerAnytimeRollout.mjs",import.meta.url))),
  verifierSha256:sha(await readFile(fileURLToPath(import.meta.url))),comparisons,admissionChecks,
  command:[process.execPath,...process.argv.slice(1)],boundaries:["Deterministic scheduler integration and Ultimate admission; no playing-strength or latency claim.",
    "Default scheduler is compared to exact frozen source rebound to the same current Engine.",
    "Unqualified Ultimate cannot run through the product loader.",
    "Historical research fallback receipts retain their original frozen scope."]};
await writeFile(outputPath,JSON.stringify(result,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify({status:result.status,schedulerComparisons:comparisons.length,admissionChecks}));
