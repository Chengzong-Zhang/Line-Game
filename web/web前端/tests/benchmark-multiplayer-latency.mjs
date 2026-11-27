import assert from "node:assert/strict";
import { readFile,mkdir,writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { GameEngine } from "../GameEngine.js";
import { saveState } from "../AIEngine.js";
import { serializeEngineState } from "../AIStateProtocol.js";
import { threePlayerCandidates } from "../ThreePlayerAI.js";
import { hexPlayerCandidates } from "../HexPlayerAI.js";
import { isolatedSearchEngine,fastPolicyCandidates,MultiplayerMinimaxAI } from "../MultiplayerSearch.js";
const files=["GameEngine.js","AIEngine.js","MultiplayerSearch.js","ThreePlayerAI.js","HexPlayerAI.js"];
const hashes=async()=>Object.fromEntries(await Promise.all(files.map(async f=>[f,createHash("sha256").update(await readFile(new URL(`../${f}`,import.meta.url))).digest("hex")])));
const sourceHashes=await hashes(), fixtures=[], rows=[];
let seed=202610223;
for(const playerCount of [3,4,5,6]){
  const engine=isolatedSearchEngine(new GameEngine({gridSize:15,playerCount,rulesVersion:"territory-v2"}));
  const actions=[];
  for(let ply=0;ply<128&&!engine.gameOver;ply++){
    const legal=engine.getLegalMoves();
    if(!legal.length){engine.skipTurn();actions.push(null);continue;}
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const point=legal[seed%legal.length].point;
    assert(engine.playMove(point).success);actions.push(point);
    if(![31,95,127].includes(ply)||engine.gameOver)continue;
    const state=serializeEngineState(engine),before=saveState(engine),t=performance.now();
    const old=playerCount===3?threePlayerCandidates(engine):hexPlayerCandidates(engine),oldMs=performance.now()-t;
    const start=performance.now(),fast=fastPolicyCandidates(engine),newMs=performance.now()-start;
    assert.deepEqual(fast,old);assert.deepEqual(saveState(engine),before);
    const ai=new MultiplayerMinimaxAI({depth:Math.min(playerCount+1,6),timeMs:650});
    const chosen=ai.getTopMoves(engine)[0];
    assert(chosen&&(chosen.type==="pass"||engine._evaluateMove(chosen.point).legal));assert.deepEqual(saveState(engine),before);
    const row={playerCount,gridSize:15,ply:ply+1,occupied:[...engine.grid.values()].filter(Boolean).length,
      edges:Object.values(engine.edges).reduce((n,s)=>n+s.size,0),history:engine.historyHashes.size,
      candidates:fast.length,oldMs,newMs,speedup:oldMs/newMs,...ai.lastSearch};
    rows.push(row);fixtures.push({state,actions:[...actions]});console.log(JSON.stringify(row));
  }
}
assert.deepEqual(await hashes(),sourceHashes,"Source changed during benchmark");
const out=resolve("docs/verification/multiplayer-20261022"),local=resolve("local_artifacts/multiplayer-20261022/latency");
await mkdir(out,{recursive:true});await mkdir(local,{recursive:true});
await writeFile(resolve(local,"fixtures.json"),JSON.stringify(fixtures));
const report={schema:"lifeline-multiplayer-latency-v1",status:"PASS_MEASURED_FIXTURES",command:"node web/web前端/tests/benchmark-multiplayer-latency.mjs",
  sourceHashes,node:process.version,platform:process.platform,rows,allSearchUnderSecond:rows.every(r=>r.elapsedMs<1000),
  limitation:"Node search only; not browser end-to-end, every possible position or device. Deadline can overrun one indivisible canonical transition/territory evaluation."};
await writeFile(resolve(out,process.argv[2]??"search-latency.json"),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify({status:report.status,cases:rows.length,allSearchUnderSecond:report.allSearchUnderSecond}));
