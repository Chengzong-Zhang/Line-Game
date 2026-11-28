import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const sha=x=>createHash('sha256').update(x).digest('hex'),read=name=>readFile(new URL(name,import.meta.url));
const put=async(name,text)=>{const old=await read(name).catch(e=>e.code==='ENOENT'?null:Promise.reject(e));
  if(old)assert.equal(sha(old),sha(text),`Preserve prepared ${name}`);else await writeFile(new URL(name,import.meta.url),text,{flag:'wx'});};
const replace=(text,a,b)=>{assert.equal(text.split(a).length,2,a);return text.replace(a,b);};
const parentBytes=await read('./hard-line-geometry-v1.manifest.json'),parent=JSON.parse(parentBytes);
for(const[name,hash]of Object.entries(parent.sourceHashes))assert.equal(sha(await read(name)),hash,name);
let search=(await read('./MultiplayerLineGeometrySearch.generated.mjs')).toString();
search='import { installNativeProbeNodeIndex } from "./NativeProbeNodeIndexV1.mjs";\n'+search;
search=replace(search,'  let pending = null, features, readingFeatures = false;',
  '  let pending = null, features, readingFeatures = false;\n  const restoreProbeNodes = installNativeProbeNodeIndex(engine, player, () => pending?.point ?? null);');
search=replace(search,'    pending = null;\n    if (descriptor)', '    pending = null;\n    restoreProbeNodes();\n    if (descriptor)');
await put('./MultiplayerProbeNodesSearch.generated.mjs',search);
for(const[from,to]of[
  ['./HardLineGeometryFallback.generated.mjs','./HardProbeNodesFallback.generated.mjs'],
  ['./MultiplayerHardLineGeometryRollout.generated.mjs','./MultiplayerHardProbeNodesRollout.generated.mjs']])
  await put(to,replace((await read(from)).toString(),'./MultiplayerLineGeometrySearch.generated.mjs','./MultiplayerProbeNodesSearch.generated.mjs'));
let runtime=(await read('./MultiplayerHardLineGeometryRuntime.generated.mjs')).toString();
runtime=replace(runtime,'./HardLineGeometryFallback.generated.mjs','./HardProbeNodesFallback.generated.mjs');
runtime=replace(runtime,'./MultiplayerHardLineGeometryRollout.generated.mjs','./MultiplayerHardProbeNodesRollout.generated.mjs');
runtime=replace(runtime,'id: "multiplayer-hard-line-geometry-v1-experiment"','id: "multiplayer-hard-probe-nodes-v1-experiment"');
await put('./MultiplayerHardProbeNodesRuntime.generated.mjs',runtime);
const sourceHashes={...parent.sourceHashes,'./hard-line-geometry-v1.manifest.json':sha(parentBytes)};
for(const name of['./NativeProbeNodeIndexV1.mjs','./prepare-hard-probe-nodes-v1.mjs',
  './MultiplayerProbeNodesSearch.generated.mjs','./HardProbeNodesFallback.generated.mjs',
  './MultiplayerHardProbeNodesRollout.generated.mjs','./MultiplayerHardProbeNodesRuntime.generated.mjs'])sourceHashes[name]=sha(await read(name));
await put('./hard-probe-nodes-v1.manifest.json',JSON.stringify({schema:'lifeline-hard-probe-nodes-v1',status:'PREPARED_NOT_RUN',
  parentManifestSha256:sha(parentBytes),sourceHashes,scope:'Native node enumeration only within one candidate traversal; every surviving node rechecked against live grid.',
  assumptions:['Pinned native _addNode adds only the acting candidate node; attack cleanup only removes nodes.',
    'Native validPositions order, complete legal action checks and all Superko history retained.',
    'Index removed in finally; never persists through a real action or across enumerations.'],
  settings:{timeMs:650,rolloutPlies:[12,24],candidateCap:null,rootOrderChanged:false},
  limits:['Not verified, integrated or strength-qualified.','Retains the parent geometry-only cache.']},null,2)+'\n');
console.log(JSON.stringify({status:'PREPARED_NOT_RUN',sourceCount:Object.keys(sourceHashes).length}));
