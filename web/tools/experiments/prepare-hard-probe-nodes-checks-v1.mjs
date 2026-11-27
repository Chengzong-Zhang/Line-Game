import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const sha=x=>createHash('sha256').update(x).digest('hex'),read=name=>readFile(new URL(name,import.meta.url));
const replace=(text,a,b)=>{assert.equal(text.split(a).length,2,a);return text.replace(a,b);};
const put=async(name,text)=>{const old=await read(name).catch(e=>e.code==='ENOENT'?null:Promise.reject(e));
  if(old)assert.equal(sha(old),sha(text),`Preserve prepared ${name}`);else await writeFile(new URL(name,import.meta.url),text,{flag:'wx'});};
const originalVerify=await read('./verify-hard-line-geometry-v1-r2.mjs');let v=originalVerify.toString();
v=replace(v,'./hard-line-geometry-v1.manifest.json','./hard-probe-nodes-v1.manifest.json');
v=replace(v,'./MultiplayerLineGeometrySearch.generated.mjs','./MultiplayerProbeNodesSearch.generated.mjs');
v=replace(v,'./MultiplayerHardLineGeometryRollout.generated.mjs','./MultiplayerHardProbeNodesRollout.generated.mjs');
v=replace(v,'./MultiplayerHardDeferredRootRollout.generated.mjs','./MultiplayerHardLineGeometryRollout.generated.mjs');
v=v.replaceAll('LINE_GEOMETRY','PROBE_NODES');
v=replace(v,"'lifeline-hard-line-geometry-correctness-v1'","'lifeline-hard-probe-nodes-correctness-v1'");
v=replace(v,'assert.deepEqual(actual,expected);unchanged(a,before);',`assert.deepEqual(actual,expected);unchanged(a,before);
    const indexed=cached.isolatedSearchEngine(a),indexedBefore=saveState(indexed);let nodeChecks=0;
    cached.visitPolicyCandidates(indexed,indexed.currentPlayer,()=>{}, {featureReader:(e,p,point,before,previous)=>{
      for(const who of e.activePlayers) {
        assert.deepEqual(e._getPlayerNodes(who),GameEngine.prototype._getPlayerNodes.call(e,who));nodeChecks++;
      }
      return native.multiplayerMoveFeatures(e,p,point,before,native.multiplayerMetrics(e),previous);
    }});
    assert(nodeChecks>0);assert.equal(indexed._getPlayerNodes,GameEngine.prototype._getPlayerNodes);
    assert.deepEqual(saveState(indexed),indexedBefore);
    const injected=new Error('injected feature-reader failure');
    assert.throws(()=>cached.visitPolicyCandidates(indexed,indexed.currentPlayer,()=>{}, {featureReader:()=>{throw injected;}}),e=>e===injected);
    assert.equal(indexed._getPlayerNodes,GameEngine.prototype._getPlayerNodes);assert.deepEqual(saveState(indexed),indexedBefore);
    record('p'+a.playerCount+'-every-native-probe-node-list-and-exception-restore',{nodeChecks});`);
v=replace(v,"limits:['Isolated cache correctness only, no wall-clock speed, strength, browser or promotion claim.']",
  `predecessorHarnessSha256:'${sha(originalVerify)}',limits:['Scoped node-index plus inherited geometry correctness only; no speed, strength, browser or promotion claim.']`);
await put('./verify-hard-probe-nodes-v1.mjs',v);
const originalBenchmark=await read('./benchmark-hard-line-geometry-v1.mjs');let b=originalBenchmark.toString();
b=replace(b,'./hard-line-geometry-v1.manifest.json','./hard-probe-nodes-v1.manifest.json');
b=replace(b,'./MultiplayerHardLineGeometryRuntime.generated.mjs','./MultiplayerHardProbeNodesRuntime.generated.mjs');
b=replace(b,'./MultiplayerHardDeferredRootRuntime.generated.mjs','./MultiplayerHardLineGeometryRuntime.generated.mjs');
b=replace(b,'node benchmark-hard-line-geometry-v1.mjs','node benchmark-hard-probe-nodes-v1.mjs');
b=replace(b,"'lifeline-hard-line-geometry-bounded-latency-v1'","'lifeline-hard-probe-nodes-bounded-latency-v1'");
b=replace(b,"'frozen deferred-root Hard versus exact line-geometry cache candidate'","'frozen line-geometry Hard versus scoped native probe-node index candidate'");
b=b.replace(/predecessorHarnessSha256: '[a-f0-9]{64}'/,`predecessorHarnessSha256: '${sha(originalBenchmark)}'`);
await put('./benchmark-hard-probe-nodes-v1.mjs',b);
console.log(JSON.stringify({status:'PREPARED_NOT_RUN',verifierSha256:sha(v),benchmarkSha256:sha(b)}));
