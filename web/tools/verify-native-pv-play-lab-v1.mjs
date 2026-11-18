// Short, same-input browser-port engineering checks, never a strength run.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {GameEngine} from '../web前端/GameEngine.js';
import {serializeEngineState} from '../web前端/AIStateProtocol.js';
import {searchNativePolicyValue} from './native-policy-value-search-v1.mjs';
import {createNativePolicyValueSearchEvaluator} from './native-policy-value-search-evaluator-v1.mjs';
import {createPinnedTrainedNativePolicyValueReference} from './native-policy-value-trained-inference-v1.mjs';
import {engineFromRelationState} from './relation-play-lab-20261118/state.mjs';
const [bundleArg,reportArg]=process.argv.slice(2);assert(isAbsolute(bundleArg??'')&&isAbsolute(reportArg??''),'Use ABS_BUNDLE ABS_REPORT');
const bundle=resolve(bundleArg),sha=b=>createHash('sha256').update(b).digest('hex');
const manifest=JSON.parse(await readFile(resolve(bundle,'offline-manifest.json'))),build=JSON.parse(await readFile(resolve(bundle,'build-receipt.json')));
assert.equal(manifest.schema,'lifeline-native-pv-play-lab-v1');assert.equal(manifest.version,build.version);
for(const row of manifest.files){const raw=await readFile(resolve(bundle,row.path));assert.equal(raw.length,row.size);assert.equal(sha(raw),row.sha256);}
const load=p=>import(pathToFileURL(resolve(bundle,p)).href);
const host='web/tools/relation-play-lab-20261118';
const {LAB_CONFIG}=await load(host+'/config.mjs'),{nativePvPlayDecision}=await load(host+'/decision.mjs');
assert.equal(LAB_CONFIG.kind,'native-policy-value-search');
const candidate=new Uint8Array(await readFile(resolve(bundle,'web/assets/candidate.json')));
assert.equal(sha(candidate),LAB_CONFIG.candidateSha256);
const reference=await createPinnedTrainedNativePolicyValueReference(candidate,LAB_CONFIG.candidateSha256);
assert.equal(reference.metadata.identity,LAB_CONFIG.candidateIdentity);assert.equal(reference.metadata.size,11);
const sequences=[[],
 [['BLACK',[4,0]],['WHITE',[5,0]],['BLACK',[0,2]],['WHITE',[4,1]],['BLACK',[2,2]],['WHITE',[3,1]],['BLACK',[2,0]],
  ['WHITE',[3,0]],['BLACK',[0,3]],['WHITE',[2,1]],['BLACK',[5,2]],['WHITE',[1,1]],['BLACK',[7,0]],['WHITE',[2,8]],['BLACK',[8,2]]],
 [['BLACK',[0,1]],['WHITE',[9,1]],['BLACK',[8,0]],['WHITE',[2,8]],['BLACK',[8,1]],['WHITE',[7,3]],['BLACK',[8,2]]]];
const rows=[];
for(const [i,seq]of sequences.entries()){
 const origin=new GameEngine({...LAB_CONFIG.settings,deferTerritoryUpdates:true});origin._isReplayingBatch=true;
 for(const [actor,point]of seq){assert.equal(origin.currentPlayer,actor);assert(origin.playMove(point).success);}
 const state=serializeEngineState(origin),raw=JSON.stringify(state),node=engineFromRelationState(state),nodeBefore=node._captureReplayState();
 const search={...LAB_CONFIG.search,maxSimulations:i===2?1:8,proofTimeMs:i===2?1000:0};
 const expected=searchNativePolicyValue(node,createNativePolicyValueSearchEvaluator(reference,{testOnly:false}),{
  testOnly:false,...search,timeMs:10000,forceRootCoverage:true,proveLeafPassWins:true});
 const actual=nativePvPlayDecision(reference,state,search,10000),s=actual.searchStats;
 assert.deepEqual(actual.point,expected.selected_action.point);assert.equal(actual.selectedIndex,expected.selected_index);
 assert.equal(actual.decisionSource,expected.decision_source);assert.deepEqual(s.legal_mask,expected.legal_mask);
 assert.deepEqual(s.roots,expected.roots);assert.equal(s.budget.simulations,expected.budget.simulations);
 assert.equal(JSON.stringify(state),raw);assert.deepEqual(node._captureReplayState(),nodeBefore);
 rows.push({index:i,state_sha256:sha(raw),source:actual.decisionSource,selected_index:actual.selectedIndex,
  simulations:s.budget.simulations,roots:s.roots.length,proof_leaves:s.roots.reduce((n,r)=>n+r.proven_leaves,0)});
}
assert.equal(rows[1].proof_leaves>0,true);assert.equal(rows[2].source,'IMMEDIATE_NATURAL_WIN');
const report={schema:'native-pv-browser-port-engineering-v1',status:'PASS_NODE_BROWSER_PORT_PARITY',bundle_version:manifest.version,
 candidate_sha256:LAB_CONFIG.candidateSha256,resources:manifest.files.length,rows,
 scope:'Three fixed native states, same model and completed simulation bounds, browser imports vs Node; not browser runtime or strength'};
await writeFile(reportArg,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(report));
