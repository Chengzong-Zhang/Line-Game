import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { GameEngine } from "../GameEngine.js";
import { restoreState } from "../AIEngine.js";
import { deserializeEngineEdges } from "../AIStateProtocol.js";
const [input, output] = process.argv.slice(2);
const data=JSON.parse(await readFile(input,"utf8")), raw=await readFile(data.asset_path);
assert.equal(createHash("sha256").update(raw).digest("hex"),data.spec.asset_sha256);
globalThis.fetch=async url=>String(url).endsWith("model-free-manifest.json")
  ? {ok:true,json:async()=>({schema:{name:"lifeline-web-model-free"},models:[data.spec]})}
  : {ok:true,arrayBuffer:async()=>raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength)};
const { loadModelFreeModel }=await import("../ModelFreeAI.js");
const model=await loadModelFreeModel(data.spec.id);
let maxProbabilityError=0;
for(const probe of data.probes){
  const s=probe.state,engine=new GameEngine({gridSize:s.gridSize,playerCount:s.playerCount,boardShape:s.boardShape,
    startPlayer:s.startPlayer,initialPositions:s.initialPositions,rulesVersion:s.rulesVersion});
  restoreState(engine,{grid:new Map(s.gridEntries),edges:deserializeEngineEdges(s,engine.activePlayers),
    historyHashes:new Set(s.historyHashes),consecutiveSkips:s.consecutiveSkips,resignedPlayers:new Set(s.resignedPlayers??[]),
    currentPlayer:s.currentPlayer,gameOver:s.gameOver,turnCount:s.turnCount,positionRevision:s.positionRevision??0,cachedTerritories:engine.cachedTerritories});
  const priors=model.evaluate(engine).priors,total=priors.reduce((a,p)=>a+p.prior,0);
  const byIndex=new Map(priors.map(p=>[engine._keyToIdx.get(p.point.join(",")),p.prior/total]));
  assert.deepEqual([...byIndex.keys()].sort((a,b)=>a-b),[...probe.legal].sort((a,b)=>a-b));
  probe.legal.forEach((index,i)=>{maxProbabilityError=Math.max(maxProbabilityError,Math.abs(byIndex.get(index)-probe.probabilities[i]));});
}
assert.ok(maxProbabilityError<1e-5,`Teacher probability parity error: ${maxProbabilityError}`);
const report={status:"PASS_MULTIPLAYER_MLP_TEACHER_PARITY",teacherId:data.spec.id,assetSha256:data.spec.asset_sha256,
  probes:data.probes.length,maxProbabilityError,pointOnlyRenormalization:true,webActivation:"ReLU"};
await writeFile(output,JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify(report));
