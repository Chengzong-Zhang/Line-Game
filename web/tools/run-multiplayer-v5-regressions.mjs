// Sequential regression runner: preserve every historical receipt and capture
// exact source hashes/exit codes. No concurrent CPU timing experiments.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
const sha=value=>createHash("sha256").update(value).digest("hex");
const output=process.argv[2];assert.ok(output);
const prefix=output.replace(/\.json$/,"-").replace(/-$/,"");
const tests="web/web前端/tests/", rows=[];
const files=["GameEngine.js","AIEngine.js","MultiplayerSearch.js","MultiplayerRollout.js","MultiplayerRuntime.js","MultiplayerModel.js"]
  .map(file=>resolve("web/web前端",file));
files.push(resolve("web/tools/run-multiplayer-v5-regressions.mjs"));
const hashes=async()=>Object.fromEntries(await Promise.all(files.map(async path=>[path,sha(await readFile(path))])));
const sourceHashes=await hashes();
const run=async(name,args)=>{
  const started=performance.now(), result=spawnSync(process.execPath,args,{encoding:"utf8",timeout:120000,maxBuffer:8*1024*1024});
  const row={name,args,exitCode:result.status,elapsedMs:performance.now()-started,stdoutSha256:sha(result.stdout??""),stderr:result.stderr};
  if(result.error)row.error=result.error.message;
  try{row.result=JSON.parse(result.stdout);}catch{row.stdout=result.stdout;}
  rows.push(row);console.log(JSON.stringify({name,exitCode:row.exitCode,elapsedMs:row.elapsedMs,status:row.result?.status}));
  if(result.status!==0){
    await writeFile(output,JSON.stringify({status:"FAIL_MULTIPLAYER_V5_REGRESSIONS",sourceHashes,rows},null,2)+"\n",{flag:"wx"});
    throw new Error(`Regression failed: ${name}: ${result.stderr||result.error||result.stdout}`);
  }
};
await run("search-legal-features-exhaustive-minimax",[tests+"verify-multiplayer-search.mjs"]);
await run("independent-default-rollout",[tests+"verify-multiplayer-rollout-independent.mjs",prefix+"-rollout-independent-v1.json"]);
await run("default-anytime-schedulers-and-runtime-fallback",[tests+"verify-multiplayer-v4-integration.mjs",
  "local_artifacts/multiplayer-20261022/runtime-pilot-v3/frozen/MultiplayerRollout.js",prefix+"-schedulers-v1.json"]);
await run("phase-incumbent",[tests+"verify-multiplayer-phase-incumbent.mjs"]);
await run("deadline-isolation",[tests+"verify-multiplayer-deadline-isolation.mjs",prefix+"-deadline-isolation-v1.json"]);
await run("anytime-isolation",[tests+"verify-multiplayer-anytime-isolation.mjs","--live",prefix+"-anytime-isolation-v1.json"]);
await run("canonical-complex-minimax-terminal-deadline",[tests+"verify-multiplayer-v5-terminal.mjs",prefix+"-terminal-deadline-v1.json"]);
assert.deepEqual(await hashes(),sourceHashes,"Sources changed during regression");
const result={status:"PASS_MULTIPLAYER_V5_RELATED_REGRESSIONS",sourceHashes,rows,
  command:[process.execPath,...process.argv.slice(1)],limits:["Regression only; old test status labels retain their historical names but source hashes identify live v5.",
    "No playing-strength gate or browser latency claim. Exact v4 candidate/rollout oracle is covered in the separate frozen-equivalence receipt."]};
await writeFile(output,JSON.stringify(result,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify({status:result.status,checks:rows.length}));
