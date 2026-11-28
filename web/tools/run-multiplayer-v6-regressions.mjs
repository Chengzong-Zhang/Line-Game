import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const output=process.argv[2]; assert(output);
const prefix=output.replace(/\.json$/,''), sha=b=>createHash('sha256').update(b).digest('hex');
const names=['GameEngine.js','AIEngine.js','AIWorker.js','AIStateProtocol.js','MultiplayerSearch.js','MultiplayerRollout.js','MultiplayerRuntime.js','MultiplayerModel.js',
  'assets/research-ai/multiplayer-v1/manifest.json','assets/research-ai/multiplayer-v1/multiplayer-ultimate-v1.f32'];
const hashes=async()=>Object.fromEntries(await Promise.all(names.map(async name=>[name,sha(await readFile(new URL('../web前端/'+name,import.meta.url)))])));
const sourceHashes=await hashes(), rows=[];
const tests=[
  ['frozen-v5-scheduling','web/tools/experiments/verify-root-deadline-integrated-v6.mjs',prefix+'-scheduling.json'],
  ['independent-rollout','web/web前端/tests/verify-multiplayer-rollout-independent.mjs',prefix+'-rollout.json'],
  ['scheduler-phase-and-runtime','web/web前端/tests/verify-multiplayer-v4-integration.mjs','local_artifacts/multiplayer-20261022/runtime-pilot-v3/frozen/MultiplayerRollout.js',prefix+'-scheduler-runtime.json'],
  ['deadline-isolation','web/web前端/tests/verify-multiplayer-deadline-isolation.mjs',prefix+'-isolation.json'],
  ['native-worker-ready','web/web前端/tests/verify-multiplayer-worker-ready.mjs',prefix+'-worker.json'],
];
for(const [name,...args]of tests){
  const start=performance.now(), result=spawnSync(process.execPath,args,{encoding:'utf8',timeout:90000,maxBuffer:4*1024*1024});
  rows.push({name,args,exitCode:result.status,elapsedMs:performance.now()-start,stdout:result.stdout,stderr:result.stderr,error:result.error?.message});
  console.log(JSON.stringify({name,exitCode:result.status,elapsedMs:rows.at(-1).elapsedMs}));
  if(result.status!==0)break;
}
const unchanged=JSON.stringify(await hashes())===JSON.stringify(sourceHashes);
const pass=rows.length===tests.length&&rows.every(row=>row.exitCode===0)&&unchanged;
await writeFile(output,JSON.stringify({status:pass?'PASS_MULTIPLAYER_V6_REGRESSIONS':'FAIL_MULTIPLAYER_V6_REGRESSIONS',sourceHashes,unchanged,rows,
  command:[process.execPath,...process.argv.slice(1)],limits:['Current Rollout + lazy Worker only; no new model/Engine/Search change.','No browser latency or playing-strength claim.']},null,2)+'\n',{flag:'wx'});
if(!pass)process.exitCode=1;
