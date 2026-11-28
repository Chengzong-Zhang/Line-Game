import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { GameEngine } from "../GameEngine.js";
import { restoreState } from "../AIEngine.js";
import { deserializeEngineEdges, serializeEngineState } from "../AIStateProtocol.js";
import { createMultiplayerModel, encodeMultiplayerPosition } from "../MultiplayerModel.js";
import { fastPolicyCandidates } from "../MultiplayerSearch.js";

const [probeFile, reportFile] = process.argv.slice(2);
assert.ok(probeFile && reportFile, "Pass parity probe file and output report.");
const data = JSON.parse(await readFile(probeFile, "utf8"));
const raw = await readFile(data.asset_path);
assert.equal(createHash("sha256").update(raw).digest("hex"), data.spec.asset_sha256);
const model = createMultiplayerModel(data.spec, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
let maxProbabilityError = 0, maxLogitError = 0, maxValueError = 0, maxFeatureError = 0, maxLinearFeatureError = 0;
const cells = new Set();
for (const probe of data.probes) {
  const s = probe.state;
  const engine = new GameEngine({gridSize:s.gridSize, playerCount:s.playerCount, boardShape:s.boardShape,
    startPlayer:s.startPlayer, initialPositions:s.initialPositions, rulesVersion:s.rulesVersion});
  restoreState(engine, {grid:new Map(s.gridEntries), edges:deserializeEngineEdges(s, engine.activePlayers),
    historyHashes:new Set(s.historyHashes), consecutiveSkips:s.consecutiveSkips,
    resignedPlayers:new Set(s.resignedPlayers ?? []), currentPlayer:s.currentPlayer, gameOver:s.gameOver,
    turnCount:s.turnCount, positionRevision:s.positionRevision ?? 0, cachedTerritories:engine.cachedTerritories});
  const before = JSON.stringify(serializeEngineState(engine));
  const encoded = encodeMultiplayerPosition(engine);
  assert.deepEqual([...encoded.legal].sort((a,b)=>a-b), [...probe.legal].sort((a,b)=>a-b), `${probe.id}: actual engine legal mask`);
  assert.equal(encoded.features.length, probe.features.length);
  encoded.features.forEach((value,i)=>{maxFeatureError=Math.max(maxFeatureError,Math.abs(value-probe.features[i]));});
  const candidates = fastPolicyCandidates(engine, engine.currentPlayer);
  const byIndex = new Map(candidates.map(c=>[engine._keyToIdx.get(c.point.join(",")),c]));
  assert.equal(byIndex.size, probe.candidateFeatures.length);
  for(const candidate of probe.candidateFeatures){
    const actual=byIndex.get(candidate.index);
    assert.ok(actual,`${probe.id}: missing candidate`);
    actual.features.forEach((value,i)=>{maxLinearFeatureError=Math.max(maxLinearFeatureError,Math.abs(value-candidate.features[i]));});
  }
  const result = model.evaluate(engine);
  const priors = new Map(result.priors.map(p=>[p.actionIndex,p.prior]));
  let sum=0;
  probe.legal.forEach((index,i)=>{
    const p=priors.get(index); assert.ok(Number.isFinite(p)&&p>=0); sum+=p;
    maxProbabilityError=Math.max(maxProbabilityError,Math.abs(p-probe.probabilities[i]));
    maxLogitError=Math.max(maxLogitError,Math.abs(result.pointScores[index]-probe.logits[i]));
  });
  maxValueError=Math.max(maxValueError,Math.abs(result.value-probe.value));
  assert.ok(Math.abs(sum-1)<1e-8);
  assert.equal(JSON.stringify(serializeEngineState(engine)),before,"Inference must preserve every rule-state field");
  cells.add(`${s.playerCount}/${s.gridSize}`);
}
assert.ok(maxFeatureError<1e-6,`Observation parity error ${maxFeatureError}`);
assert.ok(maxLinearFeatureError<1e-6,`Linear-feature parity error ${maxLinearFeatureError}`);
assert.ok(maxProbabilityError<1e-5,`Probability parity error ${maxProbabilityError}`);
assert.ok(maxLogitError<1e-4,`Logit parity error ${maxLogitError}`);
assert.ok(maxValueError<1e-4,`Value parity error ${maxValueError}`);
const report={status:"PASS_MULTIPLAYER_MODEL_PARITY",probes:data.probes.length,cells:[...cells].sort(),
  maxFeatureError,maxLinearFeatureError,maxProbabilityError,maxLogitError,maxValueError,
  actualEngineLegalMasks:true,statePreserved:true,assetSha256:data.spec.asset_sha256};
await writeFile(reportFile,JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report));
