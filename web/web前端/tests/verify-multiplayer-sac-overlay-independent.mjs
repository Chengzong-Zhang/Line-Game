import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import GameEngine from "../GameEngine.js";
import { restoreState } from "../AIEngine.js";
import { deserializeEngineEdges } from "../AIStateProtocol.js";

const root=fileURLToPath(new URL("../../../",import.meta.url)),base=resolve(process.argv[2]),overlay=resolve(process.argv[3]),output=resolve(process.argv[4]);
const sha=b=>createHash("sha256").update(b).digest("hex"),readJSON=async p=>JSON.parse(await readFile(p));
const sources=["web/web前端/GameEngine.js","web/web前端/AIEngine.js","web/web前端/AIStateProtocol.js","web/web前端/ModelFreeAI.js",
  "web/tools/train-multiplayer-teacher-overlay.py",relative(root,fileURLToPath(import.meta.url)).replaceAll("\\","/")];
const sourceHashes=Object.fromEntries(await Promise.all(sources.map(async p=>[p,sha(await readFile(resolve(root,p)))])));
const basePath=resolve(base,"manifest.json"),overlayPath=resolve(overlay,"manifest.json"),protocolPath=resolve(overlay,"protocol.json");
const baseBytes=await readFile(basePath),overlayBytes=await readFile(overlayPath),protocolBytes=await readFile(protocolPath);
const baseManifest=JSON.parse(baseBytes),manifest=JSON.parse(overlayBytes),protocol=JSON.parse(protocolBytes);
assert.equal(baseManifest.status,"COMPLETE");assert.equal(manifest.status,"COMPLETE");
assert.equal(protocol.base_manifest_sha256,sha(baseBytes));assert.equal(protocol.base_identity,baseManifest.identity);assert.equal(protocol.alpha,0.35);
assert.equal(manifest.identity,protocol.integrity);assert.equal(manifest.episodes.length,baseManifest.episodes.length);
const productionManifest=await readJSON(resolve(root,"web/web前端/assets/research-ai/model-free-manifest.json"));
const spec=productionManifest.models.find(s=>s.id===protocol.teacher_id);assert.ok(spec);assert.equal(spec.asset_sha256,protocol.teacher_asset_sha256);
const assetPath=resolve(root,"web/web前端/assets/research-ai",spec.asset),asset=await readFile(assetPath);assert.equal(sha(asset),spec.asset_sha256);
const originalFetch=globalThis.fetch;
globalThis.fetch=async url=>String(url).endsWith("model-free-manifest.json")?{ok:true,json:async()=>productionManifest}
  :{ok:true,arrayBuffer:async()=>asset.buffer.slice(asset.byteOffset,asset.byteOffset+asset.byteLength)};
let unchangedMultiplayerEpisodes=0,twoPlayerEpisodes=0,labels=0,maxProbabilityError=0,maxMixtureError=0;
const oldProtocolSourceDifferences=[];
for(const [p,h]of Object.entries(protocol.source_hashes))if(sha(await readFile(resolve(root,p)))!==h)oldProtocolSourceDifferences.push(p);
const strip=(object,keys)=>Object.fromEntries(Object.entries(object).filter(([k])=>!keys.includes(k)));
try{
  const {loadModelFreeModel}=await import("../ModelFreeAI.js"),teacher=await loadModelFreeModel(spec.id);
  for(const [ordinal,record]of manifest.episodes.entries()){
    const originalRecord=baseManifest.episodes[ordinal];assert.equal(record.id,originalRecord.id);assert.equal(record.split,originalRecord.split);
    const oldRaw=await readFile(resolve(base,originalRecord.path)),newRaw=await readFile(resolve(overlay,record.path));
    assert.equal(sha(oldRaw),originalRecord.sha256);assert.equal(sha(newRaw),record.sha256);assert.equal(record.base_sha256,originalRecord.sha256);
    const old=JSON.parse(oldRaw),episode=JSON.parse(newRaw);
    if(old.playerCount!==2){assert.ok(oldRaw.equals(newRaw));unchangedMultiplayerEpisodes++;continue;}
    twoPlayerEpisodes++;
    assert.deepEqual(strip(episode,["samples","integrity","teacherOverlay"]),strip(old,["samples","integrity"]));
    assert.equal(episode.teacherOverlay.base_episode_sha256,originalRecord.sha256);assert.equal(episode.teacherOverlay.identity,manifest.identity);
    assert.equal(episode.samples.length,old.samples.length);
    for(const [index,sample]of episode.samples.entries()){
      const original=old.samples[index],aux=sample.auxiliaryTeacher;
      assert.deepEqual(strip(sample,["target","minimaxTarget","auxiliaryTeacher"]),strip(original,["target"]));
      assert.deepEqual(sample.minimaxTarget,original.target);assert.deepEqual(sample.basicTarget,original.basicTarget);
      assert.equal(aux.id,spec.id);assert.equal(aux.asset_sha256,spec.asset_sha256);assert.equal(aux.alpha,0.35);
      assert.equal(aux.legalProbabilities.length,original.legal.length);assert.ok(aux.legalProbabilities.every(p=>Number.isFinite(p)&&p>=0));
      assert.ok(Math.abs(aux.legalProbabilities.reduce((a,b)=>a+b,0)-1)<1e-12);
      const target=original.target.map(p=>p*(1-aux.alpha));
      original.legal.forEach((action,i)=>target[action]+=aux.alpha*aux.legalProbabilities[i]);
      const total=target.reduce((a,b)=>a+b,0);target.forEach((p,i)=>{maxMixtureError=Math.max(maxMixtureError,Math.abs(p/total-sample.target[i]));});
      assert.equal(target.length,sample.target.length);assert.ok(sample.target.every(Number.isFinite));
      const legalSet=new Set(original.legal);sample.target.forEach((p,i)=>{if(!legalSet.has(i))assert.equal(p,0);});
      const s=sample.state,engine=new GameEngine({...s,deferTerritoryUpdates:true});
      restoreState(engine,{grid:new Map(s.gridEntries),edges:deserializeEngineEdges(s,engine.activePlayers),historyHashes:new Set(s.historyHashes),
        consecutiveSkips:s.consecutiveSkips,resignedPlayers:new Set(s.resignedPlayers??[]),currentPlayer:s.currentPlayer,gameOver:s.gameOver,
        turnCount:s.turnCount,positionRevision:s.positionRevision??0,cachedTerritories:engine.cachedTerritories});
      engine._isReplayingBatch=true;
      const priors=teacher.evaluate(engine).priors,mass=priors.reduce((a,p)=>a+p.prior,0);
      const byIndex=new Map(priors.map(p=>[engine._keyToIdx.get(p.point.join(",")),p.prior/mass]));
      assert.deepEqual([...byIndex.keys()].sort((a,b)=>a-b),[...original.legal].sort((a,b)=>a-b));
      original.legal.forEach((action,i)=>{maxProbabilityError=Math.max(maxProbabilityError,Math.abs(byIndex.get(action)-aux.legalProbabilities[i]));});
      labels++;
    }
  }
}finally{globalThis.fetch=originalFetch;}
assert.equal(unchangedMultiplayerEpisodes,88);assert.equal(twoPlayerEpisodes,22);assert.equal(labels,592);
assert.ok(maxProbabilityError<1e-5);assert.ok(maxMixtureError<1e-12);
for(const [p,h]of Object.entries(sourceHashes))assert.equal(sha(await readFile(resolve(root,p))),h,"source changed during independent audit");
assert.equal(sha(await readFile(basePath)),sha(baseBytes));assert.equal(sha(await readFile(overlayPath)),sha(overlayBytes));assert.equal(sha(await readFile(protocolPath)),sha(protocolBytes));assert.equal(sha(await readFile(assetPath)),spec.asset_sha256);
const report={status:"PASS_SAC_OVERLAY_INDEPENDENT_CURRENT_SOURCE",baseIdentity:baseManifest.identity,datasetIdentity:manifest.identity,
  baseManifestSha256:sha(baseBytes),overlayManifestSha256:sha(overlayBytes),protocolSha256:sha(protocolBytes),sourceHashes,
  teacherId:spec.id,teacherAssetSha256:spec.asset_sha256,alpha:protocol.alpha,unchangedMultiplayerEpisodes,twoPlayerEpisodes,labels,
  currentWebTeacherProbabilityChecks:labels,maxProbabilityError,maxMixtureError,allStatesMasksActionsBasicTargetsAndSplitsPreserved:true,
  historicalProtocolSourceDifferences:oldProtocolSourceDifferences,
  verificationCommand:"node web/web前端/tests/verify-multiplayer-sac-overlay-independent.mjs <base-root> <overlay-root> <new-report-path>",
  boundaries:"Recomputes all 592 two-player teacher distributions with current Web runtime, conditional on legal placements. PASS remains excluded. Does not rerun trajectory generation, training, recovery, strength or promote any model."};
await writeFile(output,JSON.stringify(report,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify(report,null,2));
