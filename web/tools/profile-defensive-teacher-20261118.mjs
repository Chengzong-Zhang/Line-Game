// One five-second diagnostic call. It never persists a label or fits a policy.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import {defensiveTrainingLabel} from '../web前端/DefensiveTrainingTeacher.js';
import {engineFromTrainingState,SOURCES} from './defensive-training-data-v1.mjs';
import {root} from './neural-posttraining-data-v2.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const option=name=>{const i=process.argv.indexOf(name);assert.ok(i>=0&&process.argv[i+1],`Missing ${name}`);return process.argv[i+1];};
const input=resolve(option('--input')),index=Number(option('--index')),run=option('--run-root');
assert.ok(isAbsolute(run)&&resolve(run).toLowerCase().startsWith(resolve(root,'working/tmp').toLowerCase()+'\\'));
assert.ok(Number.isSafeInteger(index)&&index>=0);
const raw=await readFile(input),rows=JSON.parse(raw);assert.ok(index<rows.length);
const state=rows[index].state,engine=engineFromTrainingState(state);
assert.equal(engine.gridSize,11);assert.equal(engine.protectionRule,'duel-first-unprotected-v1');
const sources=Object.fromEntries(await Promise.all(SOURCES.map(async p=>[p,sha(await readFile(resolve(root,p)))])));
const started=performance.now(),result=defensiveTrainingLabel(engine,{timeMs:5000,maxNodes:200000});
const elapsed=performance.now()-started;
await mkdir(run,{recursive:true});
const evidence={schema:'lifeline-defensive-teacher-cpu-diagnostic-v1',observedUtc:new Date().toISOString(),
scope:'Single bounded CPU profile; not a product label/data run or throughput estimate',input,inputSha256:sha(raw),index,
id:rows[index].id,stateSha256:sha(JSON.stringify(state)),sourceHashes:sources,node:process.version,execArgv:process.execArgv,
budget:{timeMs:5000,maxNodes:200000},elapsedMs:elapsed,status:result.status,search:result.search,labelPersisted:false,training:false};
await writeFile(resolve(run,'teacher-diagnostic.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({runRoot:run,status:evidence.status,elapsedMs:elapsed,nodes:result.search.nodes,rootActionsCompleted:result.search.rootActionsCompleted,labelPersisted:false}));
