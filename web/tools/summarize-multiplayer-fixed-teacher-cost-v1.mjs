import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sha, unseal } from './multiplayer-data-lib.mjs';

const [rootArg,outputArg]=process.argv.slice(2);assert(rootArg&&outputArg,'Expected runRoot and fresh output JSON');
const root=resolve(rootArg),fileHashes={};
const sealedFile=async relative=>{const path=resolve(root,relative),bytes=await readFile(path);fileHashes[relative]=sha(bytes);return unseal(JSON.parse(bytes));};
const protocol=await sealedFile('protocol.json'),verification=await sealedFile('verification.json'),supervisor=await sealedFile('supervisor-state.json');
const budget=await sealedFile('absolute-budget.json'),watcher=await sealedFile('proposal-budget-watch.json');
assert.equal(protocol.config.mode,'cost-calibration');assert.equal(protocol.config.singleRoot,true);
assert.equal(verification.status,'COMPLETE_FIXED_TEACHER_JOB');assert.equal(supervisor.status,'COMPLETE');assert.equal(supervisor.worker_pid,null);
assert.equal(verification.completeComparisons,0);assert.equal(verification.eligibleLabels,0);
assert.equal(watcher.status,'FINISHED_WITHOUT_UNCOMMITTED_PROPOSAL_TIMEOUT');
for(const [path,expected]of Object.entries({...protocol.files,...protocol.implementations}))assert.equal(sha(await readFile(path)),expected,'Runtime/source/input drift');
for(const [path,expected]of Object.entries(protocol.frozen))assert.equal(sha(await readFile(resolve(root,'frozen',path))),expected,'Frozen runtime drift');
const rows=[];
for(const selection of protocol.selections){
  const dir=`units/${selection.sampleId}`,proposal=(await sealedFile(`${dir}/proposal.json`)).proposal,cells=[];
  for(const horizon of protocol.config.horizons)for(const response of protocol.config.responses){
    const basename=`candidate-0-h${horizon}-${response}`,result=await sealedFile(`${dir}/${basename}.json`);
    const checkpoint=(await sealedFile(`${dir}/${basename}.checkpoint.json`)).checkpoint;
    assert(['COMPLETE','BUDGET_EXHAUSTED'].includes(result.status));
    assert.equal(checkpoint.horizon,horizon);assert.equal(checkpoint.response,response);
    const actions=checkpoint.actions.length,allContinuationActionsCommitted=actions===horizon+1;
    cells.push({horizon,response,status:result.status,elapsedMs:result.cell?.elapsedMs??result.elapsedMs,
      committedActions:actions,lastCommittedActionElapsedMs:checkpoint.elapsedMs,allContinuationActionsCommitted,
      timeoutAfterCompleteActionPrefix:result.status==='BUDGET_EXHAUSTED'&&allContinuationActionsCommitted,
      terminal:result.cell?.terminal??checkpoint.state.gameOver,score:result.cell?.score??null});
  }
  rows.push({sampleId:selection.sampleId,players:selection.playerCount,ply:selection.ply,split:selection.split,
    proposalMs:proposal.elapsedMs,minimaxMs:proposal.minimax.elapsedMs,minimaxNodes:proposal.minimax.nodes,
    proposedCandidates:proposal.candidates.length,evaluatedCandidates:1,point:proposal.candidates[0].point,cells});
}
const complete=rows.flatMap(row=>row.cells).filter(cell=>cell.status==='COMPLETE'),exhausted=rows.flatMap(row=>row.cells).filter(cell=>cell.status==='BUDGET_EXHAUSTED');
assert.equal(complete.length,verification.completedCells);assert.equal(exhausted.length,verification.exhaustedCells);
const result={schema:'lifeline-fixed-teacher-cost-summary-v1',status:'COMPLETE_COST_CALIBRATION_WITH_INCOMPLETE_CELLS',createdAt:new Date().toISOString(),root,
  datasetAcceptance:protocol.config.acceptance,rows,totals:{proposals:rows.length,cells:complete.length+exhausted.length,complete:complete.length,
    budgetExhausted:exhausted.length,completeComparisons:0,eligibleLabels:0,supervisorAttempts:supervisor.attempts,abnormalExits:supervisor.abnormal_exits,
    wallElapsedMs:supervisor.updated_epoch_ms-budget.createdEpochMs},
  phaseEvidence:{budgetExhaustedAfterAllContinuationActions:exhausted.filter(cell=>cell.timeoutAfterCompleteActionPrefix).length,
    maxLastActionElapsedMs:Math.max(...exhausted.map(cell=>cell.lastCommittedActionElapsedMs)),
    interpretation:'All five exhausted cells committed the full root plus requested continuation. The following native territory-area scoring stage did not finish within the cumulative 30-second cell limit.'},
  independentVerificationCommand:`node web/tools/multiplayer-fixed-teacher-job-v1.mjs verify --root ${rootArg}`,
  reproductionCommand:[process.execPath,...process.argv.slice(1)],fileHashes,
  boundaries:['Four train-only cost states, permanently excluded by sample ID and observation hash from fitting.',
    'Single GNN root only; these are not full candidate-set labels or teacher-quality evidence.',
    'Five normal cell timeouts are permanent incomplete results, never medium fallback targets.',
    'CPU cost samples do not establish browser inference latency or playing strength. No new model training was launched.']};
await writeFile(outputArg,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:result.status,totals:result.totals,output:resolve(outputArg)}));
