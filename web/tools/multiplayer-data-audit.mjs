import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json,unseal,sha,atomic,immutable,seal,loadRuntime,outcome } from './multiplayer-data-lib.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),run=resolve(process.argv[2]??'local_artifacts/multiplayer-20261022/data');
const manifest=unseal(await json(resolve(run,'manifest.json')));
assert.equal(manifest.status,'COMPLETE');
for(const [path,hash] of Object.entries(manifest.source_hashes))assert.equal(sha(await readFile(path)),hash,`Changed source ${path}`);
const runtime=await loadRuntime(resolve(run,'frozen')),seen=new Set(),coverage={},depths={},behaviors={};
let samples=0,steps=0,terminal=0,legalityProbes=0;
for(const record of manifest.episodes) {
  assert(!seen.has(record.id));seen.add(record.id);
  const raw=await readFile(resolve(run,record.path));assert.equal(sha(raw),record.sha256);
  const episode=unseal(JSON.parse(raw));assert.equal(episode.id,record.id);assert.equal(episode.split,record.split);assert.equal(episode.samples.length,record.samples);
  const engine=new runtime.GameEngine({gridSize:episode.gridSize,playerCount:episode.playerCount,boardShape:episode.boardShape,rulesVersion:'territory-v2',deferTerritoryUpdates:true});engine._isReplayingBatch=true;
  const N=engine.validPositions.length;let sampleIndex=0;
  for(let i=0;i<episode.actions.length;i++) {
    const action=episode.actions[i];assert.equal(action.player,engine.currentPlayer);
    behaviors[action.behavior]=(behaviors[action.behavior]??0)+1;
    const sample=episode.samples[sampleIndex];
    if(action.point!==null) {
      assert(sample);
      // Isolated search clones spell out default homes and therefore serialize
      // them as custom; canonical construction may omit that equivalent field.
      const normalizeState=state=>({...state,initialPositions:state.initialPositions??engine.initialPositions});
      assert.deepEqual(normalizeState(sample.state),normalizeState(runtime.serializeEngineState(engine)));
      assert.equal(sample.features.length,N);assert.equal(sample.target.length,N);assert.equal(sample.basicTarget.length,N);
      assert(sample.features.every(f=>f.length===11&&f.every(Number.isFinite)));
      assert.deepEqual(sample.candidateFeatures.map(c=>c.index),sample.legal);assert(sample.candidateFeatures.every(c=>c.features.length===16&&c.features.every(Number.isFinite)));
      const legal=new Set(sample.legal);assert.equal(legal.size,sample.legal.length);assert(legal.has(sample.actionIndex));
      for(const target of [sample.target,sample.basicTarget]) {assert(target.every((p,j)=>Number.isFinite(p)&&p>=0&&(p===0||legal.has(j))));assert(Math.abs(target.reduce((s,p)=>s+p,0)-1)<1e-8);}
      assert.equal(sample.relations.length,3);
      for(const relation of sample.relations) {assert.equal(relation.length,N);relation.forEach((neighbors,j)=>neighbors.forEach(k=>{assert(Number.isInteger(k)&&k>=0&&k<N);assert(relation[k].includes(j));}));}
      if(i===0||i===episode.actions.length-1) {
        const canonical=engine.getLegalMoves(engine.currentPlayer).map(m=>engine._keyToIdx.get(m.point.join(','))).sort((a,b)=>a-b);
        assert.deepEqual([...legal].sort((a,b)=>a-b),canonical);legalityProbes++;
      }
      assert.equal(engine._keyToIdx.get(action.point.join(',')),sample.actionIndex);
      depths[sample.teacher.completedDepth]=(depths[sample.teacher.completedDepth]??0)+1;
      sampleIndex++;samples++;
    }
    assert((action.point===null?engine.skipTurn():engine.playMove(action.point)).success);steps++;
  }
  assert.equal(sampleIndex,episode.samples.length);assert.equal(engine.gameOver,episode.terminal);assert.equal(episode.truncated,!episode.terminal);
  assert.deepEqual(outcome(engine),episode.outcome);if(episode.terminal)terminal++;
  const cell=`${episode.playerCount}p/${episode.gridSize}/${episode.split}`;coverage[cell]=(coverage[cell]??0)+episode.samples.length;
}
for(const p of manifest.config.playerCounts)for(const size of manifest.config.sizes)for(const split of ['train','validation'])assert(coverage[`${p}p/${size}/${split}`]>0);
const summary={status:'PASS-DATA-REPLAY-AND-CONTRACT',evidenceTier:'PILOT-ONLY',manifest_sha256:sha(await readFile(resolve(run,'manifest.json'))),identity:manifest.identity,episodes:seen.size,samples,steps,terminal,truncated:seen.size-terminal,wholeTrajectorySplit:true,playerCounts:manifest.config.playerCounts,boardSizes:manifest.config.sizes,coverage,teacherCompletedDepth:depths,behaviorCounts:behaviors,canonicalLegalSetProbes:legalityProbes,source_hashes:manifest.source_hashes,command:`node web/tools/multiplayer-data-audit.mjs "${run}"`,boundaries:'Verifies trajectory replay, source identity, masks, targets, graph shapes and whole-trajectory splits; does not establish playing strength or terminal reward for truncated trajectories.'};
const checkpoint=unseal(await json(resolve(run,'checkpoint.json'))),provenanceSegments=[];
if(checkpoint.migration) {
  const old=unseal(await json(resolve(checkpoint.migration.source,'checkpoint.json')));
  assert.equal(old.identity,checkpoint.migration.identity);
  const archivedSources={'multiplayer-data-run.mjs':resolve(checkpoint.migration.source,'frozen/data-worker-v1.mjs'),'multiplayer-data-lib.mjs':resolve(checkpoint.migration.source,'frozen/data-lib-v1.mjs')};
  for(const [path,hash] of Object.entries(old.source_hashes)){
    if(sha(await readFile(path))===hash)continue;
    const archive=Object.entries(archivedSources).find(([name])=>path.endsWith(name))?.[1];assert(archive);assert.equal(sha(await readFile(archive)),hash);
  }
  for(const record of old.completed)assert.equal(manifest.episodes.find(e=>e.id===record.id)?.sha256,record.sha256);
  provenanceSegments.push({identity:old.identity,completedEpisodeIds:old.completed.map(e=>e.id),committedActions:old.steps,inProgressPrefix:old.current,source_hashes:old.source_hashes,archivedSources});
}
provenanceSegments.push({identity:manifest.identity,source_hashes:manifest.source_hashes});
await immutable(resolve(run,'manifest-final.json'),seal({...manifest,verification:{status:summary.status,actionsReplayed:steps,legalSetProbes:legalityProbes},provenanceSegments,migration:checkpoint.migration??null,actionContract:'placement-only; no learned voluntary PASS target'}));
summary.publication_manifest=resolve(run,'manifest-final.json');summary.publication_manifest_sha256=sha(await readFile(resolve(run,'manifest-final.json')));
await atomic(resolve(root,'docs/verification/multiplayer-20261022/data-summary.json'),summary);console.log(JSON.stringify(summary));
