import { spawn } from "node:child_process";
import { openSync, closeSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { atomic, unseal } from "./multiplayer-data-lib.mjs";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"../.."), data=resolve(process.argv[2]),report=resolve(process.argv[3]),run=resolve(process.argv[4]);
const worker=resolve(root,"web/web前端/tests/verify-multiplayer-dataset-live-rules-v2.mjs"),job=resolve(run,"supervised-job.json");
const manifest=unseal(JSON.parse(await readFile(resolve(data,"manifest.json"),"utf8")));
await mkdir(run,{recursive:true});
await atomic(job,{schema:"lifeline-supervised-job-v1",command:[process.execPath,worker,data,report,run,"--crash-after-one-episode"],cwd:root,run_root:run,
  identity_files:[worker,fileURLToPath(import.meta.url),resolve(root,"web/tools/multiplayer-data-lib.mjs"),resolve(root,"web/web前端/GameEngine.js"),resolve(data,"frozen/GameEngine.js"),resolve(data,"manifest.json"),...manifest.episodes.map(r=>resolve(data,r.path))],
  max_wall_seconds:1200,worker_wall_seconds:240,max_restarts:5,max_no_progress_exits:2,poll_ms:1000});
const out=openSync(resolve(run,"supervisor.stdout.log"),"a"),err=openSync(resolve(run,"supervisor.stderr.log"),"a");
const child=spawn(process.execPath,[resolve(root,"web/tools/supervise-three-player-job.mjs"),"--job",job],{cwd:root,windowsHide:true,detached:true,stdio:["ignore",out,err]});
child.unref();closeSync(out);closeSync(err);
console.log(JSON.stringify({pid:child.pid,run,job,pause:resolve(run,"PAUSE"),stop:resolve(run,"STOP"),resume:`node web/tools/supervise-three-player-job.mjs --job "${job}" --resume`,scope:"all rule transitions and actual terminal labels only",recoveryProbe:"first committed episode injects exit 86; supervisor must resume without repeating it"}));
