// Operational guard: a worker wall timeout before a proposal is committed must
// stop this cost experiment, not rerun the uncheckpointed proposal three times.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, unseal, seal, sha, atomic, lease } from './multiplayer-data-lib.mjs';

const index=process.argv.indexOf('--root');
if(index<0||!process.argv[index+1])throw new Error('Expected --root');
const root=resolve(process.argv[index+1]),release=await lease(resolve(root,'proposal-budget-watch'));
const protocol=unseal(await json(resolve(root,'protocol.json'))),selfSha256=sha(await readFile(fileURLToPath(import.meta.url)));
const inherited = unseal(await json(protocol.inheritanceLedgerRef.path));
if (sha(await readFile(protocol.inheritanceLedgerRef.path)) !== protocol.inheritanceLedgerRef.sha256) throw new Error('V2 inheritance ledger drift');
const inheritedProposals = new Set(inherited.entries.filter(row => row.proposalOrigin).map(row => row.sampleRef.sampleId));
const jobSha256=sha(await readFile(resolve(root,'supervised-job.json'))),protocolSha256=sha(await readFile(resolve(root,'protocol.json')));
const receipt={schema:'lifeline-teacher-proposal-budget-watch-v2',pid:process.pid,status:'RUNNING',createdAt:new Date().toISOString(),selfSha256,root,jobSha256,protocolSha256,checkedAttempts:[]};
const exists=async path=>Boolean(await readFile(path).catch(e=>e.code==='ENOENT'?null:Promise.reject(e)));
const save=()=>atomic(resolve(root,'proposal-budget-watch.json'),seal(receipt));
try {
  await save();
  while(true){
    if(sha(await readFile(resolve(root,'supervised-job.json')))!==jobSha256
      ||sha(await readFile(resolve(root,'protocol.json')))!==protocolSha256)throw new Error('Watched run identity drift');
    const raw=await json(resolve(root,'supervisor-state.json'),true),state=raw?unseal(raw):null;
    if(state)receipt.supervisorIdentity=state.identity;
    const files=await readdir(root);
    for(const file of files.filter(name=>/^worker-\d+\.exit\.json$/.test(name))){
      const exit=await json(resolve(root,file));
      if(receipt.checkedAttempts.includes(exit.attempt))continue;
      receipt.checkedAttempts.push(exit.attempt);
      if(exit.cancelled==='WORKER_TIMEOUT'){
        const launch=await json(resolve(root,`worker-${exit.attempt}.launch.json`));
        if(!state||exit.identity!==state.identity||launch.identity!==state.identity
          ||exit.worker_pid!==launch.worker_pid||exit.host_pid!==launch.host_pid)throw new Error('Worker identity mismatch; refuse STOP');
        const unitNames=await readdir(resolve(root,'units')).catch(e=>e.code==='ENOENT'?[]:Promise.reject(e));
        const missing=[];
        for(const selection of protocol.selections)if(!inheritedProposals.has(selection.sampleId) && unitNames.includes(selection.sampleId)
          &&!await exists(resolve(root,'units',selection.sampleId,'proposal.json')))missing.push(selection.sampleId);
        if(missing.length){
          const outcome={schema:'lifeline-teacher-uncommitted-proposal-budget-v2',status:'PROPOSAL_WORKER_WALL_BUDGET_EXHAUSTED',
            observedAt:new Date().toISOString(),attempt:exit.attempt,exit,missingProposals:missing,watcherSha256:selfSha256,
            complete:false,eligibleLabel:false,scope:'A synchronous proposal exceeded the worker wall ceiling before persistence. This is not a cell timeout or a completed cost measurement.'};
          await writeFile(resolve(root,'proposal-wall-budget-outcome.json'),JSON.stringify(seal(outcome))+'\n',{flag:'wx'});
          if(!await exists(resolve(root,'STOP')))await writeFile(resolve(root,'STOP'),'Stop after the first uncommitted proposal worker wall timeout. Preserve all partial evidence.\n',{flag:'wx'});
          receipt.status='STOP_REQUESTED_UNCOMMITTED_PROPOSAL';receipt.outcomeSha256=sha(await readFile(resolve(root,'proposal-wall-budget-outcome.json')));await save();
        }
      }
    }
    if(state&&['COMPLETE','STOPPED','PAUSED','BUDGET_EXHAUSTED','FATAL','RETRY_EXHAUSTED','INTERRUPTED'].includes(state.status)&&state.worker_pid===null){
      receipt.finalSupervisorStatus=state.status;receipt.finishedAt=new Date().toISOString();
      if(receipt.status==='RUNNING')receipt.status='FINISHED_WITHOUT_UNCOMMITTED_PROPOSAL_TIMEOUT';
      await save();break;
    }
    await new Promise(done=>setTimeout(done,50));
  }
}finally{await release();}
