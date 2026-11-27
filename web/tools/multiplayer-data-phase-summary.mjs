import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json,unseal,sha,atomic } from './multiplayer-data-lib.mjs';
const run=resolve(process.argv[2]??'local_artifacts/multiplayer-20261022/v3-hard-screen'),out=resolve(process.argv[3]??'docs/verification/multiplayer-20261022/v3-hard-screen-phases.json');
const raw=await readFile(resolve(run,'manifest.json')),manifest=unseal(JSON.parse(raw));assert.equal(manifest.status,'COMPLETE');
const actions=[];
for(const ref of manifest.games){const bytes=await readFile(resolve(run,ref.path));assert.equal(sha(bytes),ref.sha256);const game=unseal(JSON.parse(bytes));for(const action of game.actions)if(['hard','ultimate'].includes(action.tier))actions.push({...action,playerCount:game.players,seat:game.seat,game:game.id});}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function summarize(rows){let phase12=0,phase24=0,changedFrom12=0,retainedIncumbent24=0,changedIncumbent24=0,unobservedIncumbent24=0,phase36=0;
  for(const row of rows){const phases=row.search?.completedPhases??[],p12=phases.findLast(p=>p.rolloutPlies===12),p24=phases.findLast(p=>p.rolloutPlies===24);phase12+=+!!p12;phase24+=+!!p24;phase36+=+phases.some(p=>p.rolloutPlies===36);if(p12&&p24&&!same(p12.selectedPoint,p24.selectedPoint))changedFrom12++;if(p24){if(!Number.isFinite(p24.incumbentScore))unobservedIncumbent24++;else if(same(p24.selectedPoint,p24.incumbentPoint))retainedIncumbent24++;else changedIncumbent24++;}}
  return{decisions:rows.length,completed12:phase12,completed24:phase24,completed24Fraction:rows.length?phase24/rows.length:null,completed36:phase36,phase24ChangesFrom12:changedFrom12,phase24RetainsIncumbent:retainedIncumbent24,phase24ChangesIncumbent:changedIncumbent24,phase24WithoutIncumbentTelemetry:unobservedIncumbent24,noCompletedPhase:rows.filter(r=>!r.search?.completedPhases?.length).length,usedFallback:rows.filter(r=>r.search?.usedFallback).length,timedOut:rows.filter(r=>r.search?.timedOut).length};}
const tiers=[...new Set(actions.map(a=>a.tier))].map(tier=>{const rows=actions.filter(a=>a.tier===tier);return{tier,...summarize(rows),byPlayerCount:manifest.config.playerCounts.map(playerCount=>({playerCount,...summarize(rows.filter(r=>r.playerCount===playerCount))}))};});
const report={status:'PASS-RECORDED-COMPLETED-PHASE-COUNTS',manifest_sha256:sha(raw),identity:manifest.identity,tiers,command:['node','web/tools/multiplayer-data-phase-summary.mjs',...process.argv.slice(2)],boundary:'Recorded decision counts, not counterfactual causal strength. Retaining an incumbent does not prove the near-tie rule overrode a different pre-anchor winner, because that candidate is not logged.'};
await atomic(out,report);console.log(JSON.stringify(report));
