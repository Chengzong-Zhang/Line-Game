import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const [input,output]=process.argv.slice(2);
assert(input&&output,'Provide the saved browser receipt and a new compact output path.');
const bytes=await readFile(input),r=JSON.parse(bytes),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(r.schema,'lifeline-multiplayer-browser-v1');assert.equal(r.status,'PASS');
assert.deepEqual(r.errors,[]);assert.deepEqual(r.tiers,['easy','medium','hard','ultimate']);
assert.equal(r.rows.length,112);assert.equal(r.underOneSecond,true);
for(const [name,hash]of Object.entries(r.sourceHashes))assert.equal(sha(await readFile(resolve('web/web前端',name))),hash,`Current source drift: ${name}`);
const summary=rows=>{
  const ms=rows.map(r=>r.elapsedMs).sort((a,b)=>a-b),q=p=>ms[Math.floor((ms.length-1)*p)];
  return {requests:rows.length,minMs:ms[0],p50Ms:q(.5),p95Ms:q(.95),maxMs:ms.at(-1),
    terminalScoringInterruptions:rows.filter(r=>r.stats?.terminalScoringInterrupted).length};
};
const result={status:'PASS_BROWSER_MULTIPLAYER_112_REQUESTS',timestamp:r.timestamp,userAgent:r.userAgent,
  sourceHashes:r.sourceHashes,rawReceipt:resolve(input),rawReceiptSha256:sha(bytes),
  measured:summary(r.rows),byDifficulty:Object.fromEntries(r.tiers.map(t=>[t,summary(r.rows.filter(row=>row.tier===t))])),
  terminalThreats:r.rows.filter(row=>row.case.startsWith('terminal-threat-')).map(({case:name,tier,elapsedMs,stats})=>({case:name,tier,elapsedMs,completedDepth:stats?.completedDepth??null,terminalScoringInterrupted:stats?.terminalScoringInterrupted??false})),
  checks:['real module Worker','selected model identity','request revision and player identity','canonical placement legality or explicit PASS','input state unchanged','start/end source and weight hashes stable','all replies below 1000 ms'],
  command:`node web/tools/summarize-multiplayer-browser.mjs "${input}" "${output}"`,
  boundaries:'Desktop Chrome, 28 fixed states per tier: 3–6 players, initial sizes 5/9/15, 15-row mid/late positions, and four authentic pass-to-terminal threats. Not a universal hardware/state guarantee or a playing-strength result.'};
await writeFile(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:result.status,...result.measured}));
