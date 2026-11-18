// Read-only provenance/recorded-state audit; no model forward or native replay.
import { createHash } from 'node:crypto';
import { open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePythonCandidateEnvelope } from './python-candidate-envelope-v1.mjs';

const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../..');
const sha=x=>createHash('sha256').update(x).digest('hex'),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const norm=x=>process.platform==='win32'?resolve(x).toLowerCase():resolve(x),inside=(p,r)=>norm(p).startsWith(norm(r)+sep);
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const prefixes={
 'r2-eval-1':'0f8705f4a227d87f84a77af9c35dfb1ce5c4d9f6efb2be048f5344364b1a8790',
 'r2-eval-2':'9218c8674cb78691d40c19f3943f24a1623657fb2beeae46ec3b21af863a466b',
 'r2-eval-3':'12340e2ef1e5c0b9e72df3fb51e34ff2d47fab65c1c74cff85ecef01eee825ce',
 'r2-eval-4':'cf8fbc3a89bc4880ae4e55730a0c917d15d82fd4b031e51441f97982757a0d0c'};
const targets=new Map(Object.entries(prefixes).map(([id,hash])=>[hash,id]));
async function pinned(path,expected){check(isAbsolute(path??'')&&hex(expected),'Expected absolute path and SHA-256');
 const raw=await readFile(path);check(sha(raw)===expected,`Hash mismatch: ${path}`);return raw;}
function child(root,path){check(typeof path==='string'&&path&&!isAbsolute(path)&&!path.includes('\\')
 &&path.split('/').every(x=>x&&x!=='.'&&x!=='..'),'Invalid trajectory path');const p=resolve(root,path);
 check(inside(p,root),'Escaped dataset root');return p;}

// candidate: {path,sha256}; OR manifests: [{path,sha256,model_sha256?}].
// Explicit manifest input audits exactly the supplied set and cannot establish
// that the set includes every ancestor of a model.
export async function auditNativeFinalPrefixOverlap({candidate,manifests}){
 check(Boolean(candidate)!==Boolean(manifests),'Specify either candidate or explicit manifest chain');
 const contexts=[],boundaries=[],seenCandidates=new Set();
 if(candidate){
  let pin=candidate;
  for(let depth=0;pin;depth++){
   if(depth>=100){boundaries.push({kind:'ancestor_limit',depth});break;}
   if(!isAbsolute(pin.path??'')||!hex(pin.sha256)){boundaries.push({kind:'invalid_parent_reference',depth,...pin});break;}
   if(seenCandidates.has(pin.sha256)){boundaries.push({kind:'candidate_cycle',depth,sha256:pin.sha256});break;}
   seenCandidates.add(pin.sha256);let parsed;
   try{parsed=parsePythonCandidateEnvelope(new Uint8Array(await pinned(pin.path,pin.sha256)),pin.sha256).body;}
   catch(e){boundaries.push({kind:'candidate_unavailable_or_invalid',depth,path:pin.path,sha256:pin.sha256,detail:e.message});break;}
   if(parsed.schema==='lifeline-native-relation-policy-value-v1'&&parsed.status==='UNTRAINED_VALUE_HEAD'){
    boundaries.push({kind:'untrained_initialization_or_older_non_native_ancestor',depth,candidate_sha256:pin.sha256,
     older_parent_sha256:parsed.initialization?.parent_candidate_sha256??null,
     note:'This initialization has no parent path or native training manifest; earlier source was not inspected.'});break;
   }
   if(parsed.schema!=='lifeline-native-relation-policy-value-trained-v1'){
    boundaries.push({kind:'unsupported_non_native_candidate',depth,path:pin.path,sha256:pin.sha256,schema:parsed.schema??null});break;}
   const directory=dirname(pin.path),configPath=resolve(directory,'config.json'),receiptPath=resolve(directory,'fit-receipt.json');
   let configRaw,config,receipt;
   try{configRaw=await readFile(configPath);config=JSON.parse(configRaw);receipt=JSON.parse(await readFile(receiptPath));
    check(receipt.schema==='lifeline-native-policy-value-fit-receipt-v1'&&receipt.status==='FIT_COMPLETE_NOT_ADMITTED'
     &&receipt.candidate_sha256===pin.sha256&&receipt.identity===parsed.identity&&receipt.config_sha256===sha(configRaw)
     &&receipt.manifest_sha256===parsed.dataset_manifest_sha256&&config.manifestSha256===parsed.dataset_manifest_sha256
     &&config.parentCandidateSha256===parsed.parent_candidate_sha256&&isAbsolute(config.manifestPath??'')
     &&isAbsolute(config.parentCandidatePath??''),'Fit receipt/config identity mismatch');
   }catch(e){boundaries.push({kind:'fit_evidence_unavailable_or_invalid',depth,path:configPath,
     candidate_sha256:pin.sha256,detail:e.message});break;}
   contexts.push({model_sha256:pin.sha256,ancestor_depth:depth,path:config.manifestPath,
    sha256:config.manifestSha256,config_path:configPath,config_sha256:sha(configRaw),receipt_path:receiptPath});
   pin={path:config.parentCandidatePath,sha256:config.parentCandidateSha256};
  }
 }else{
  check(Array.isArray(manifests)&&manifests.length>0,'Expected nonempty manifest chain');
  for(const [i,x] of manifests.entries())contexts.push({model_sha256:x.model_sha256??null,ancestor_depth:i,path:x.path,sha256:x.sha256});
  boundaries.push({kind:'explicit_chain_not_proven_complete',note:'Caller-supplied manifest list cannot establish all model ancestors.'});
 }
 const hits=[],scanned=[],trajectoryCache=new Map();
 for(const context of contexts){
  let raw,m;
  try{raw=await pinned(context.path,context.sha256);m=JSON.parse(raw);
   check(m.schema==='lifeline-native-policy-value-dataset-v1'&&m.status==='FROZEN_DATA_NOT_TRAINED'
    &&m.domain?.gridSize===11&&m.domain?.rulesVersion==='territory-v3'&&Array.isArray(m.records),'Unsupported or non-native training manifest');
  }catch(e){boundaries.push({kind:'manifest_unavailable_or_non_native',...context,detail:e.message});continue;}
  const paths=new Map();
  for(const r of m.records){
   if(!r?.trajectory||!['train','validation'].includes(r.split)||!hex(r.trajectory.sha256)){
    boundaries.push({kind:'invalid_manifest_record',manifest_sha256:context.sha256,record_id:r?.id??null});continue;}
   let path;try{path=child(dirname(context.path),r.trajectory.path);}catch(e){boundaries.push({kind:'invalid_trajectory_path',detail:e.message});continue;}
   const key=norm(path)+'|'+r.trajectory.sha256;
   if(!paths.has(key))paths.set(key,{path,sha256:r.trajectory.sha256,splits:new Set(),record_ids:[]});
   const row=paths.get(key);row.splits.add(r.split);row.record_ids.push(r.id);
  }
  let checked=0;
  for(const [key,row] of paths){
   let cached=trajectoryCache.get(row.sha256);
   try{const trRaw=await pinned(row.path,row.sha256);
    if(!cached){const tr=JSON.parse(trRaw);
     check(tr.schema==='lifeline-native-terminal-trajectory-v1'&&tr.settings?.gridSize===11
      &&tr.settings?.rulesVersion==='territory-v3'&&Array.isArray(tr.actions)&&typeof tr.game_id==='string',
      'Non-native or malformed trajectory');
     const positions=new Map();
     for(const [i,a] of tr.actions.entries()){
      check(hex(a.before_sha256)&&hex(a.after_sha256)&&(!i||tr.actions[i-1].after_sha256===a.before_sha256),
       'Invalid recorded state hash chain');
      for(const [h,step] of [[a.before_sha256,i],[a.after_sha256,i+1]])if(targets.has(h))positions.set(`${h}:${step}`,{prefix:targets.get(h),state_sha256:h,state_index:step});
     }
     cached={game_id:tr.game_id,matches:[...positions.values()]};trajectoryCache.set(row.sha256,cached);
    }
   }catch(e){boundaries.push({kind:'trajectory_unavailable_or_non_native',manifest_sha256:context.sha256,path:row.path,
     expected_sha256:row.sha256,detail:e.message});continue;}
   checked++;
   for(const match of cached.matches)hits.push({...match,model_sha256:context.model_sha256,ancestor_depth:context.ancestor_depth,
    manifest_sha256:context.sha256,trajectory_sha256:row.sha256,trajectory_path:row.path,game_id:cached.game_id,
    splits:[...row.splits].sort(),record_ids:row.record_ids});
  }
  scanned.push({...context,records:m.records.length,distinct_trajectory_refs:paths.size,trajectories_checked:checked});
 }
 return {schema:'lifeline-final-prefix-overlap-audit-v1',status:hits.length?'MATCHES_FOUND':boundaries.length?'NO_MATCH_WITH_UNCHECKED_BOUNDARY':'NO_MATCH_IN_CHECKED_INPUTS',
  prefixes,scanned,distinct_trajectory_reads:trajectoryCache.size,hits,boundaries,
  limitations:['Recorded SHA-256 comparisons only; no native state replay or model inference.',
   'Absence of a recorded matching hash does not prove independence from earlier unavailable or non-native ancestors.',
   'All before/after hashes in each referenced trajectory are checked, including setup and unselected decisions.']};
}
if(process.argv[1]&&resolve(process.argv[1])===self){
 const args=process.argv.slice(2),map=new Map();for(let i=0;i<args.length;i+=2){
  check(['--candidate','--candidate-sha256','--manifest-chain','--output'].includes(args[i])&&!map.has(args[i])&&args[i+1], 'Invalid CLI arguments');map.set(args[i],args[i+1]);}
 const candidate=map.has('--candidate')?{path:map.get('--candidate'),sha256:map.get('--candidate-sha256')}:undefined;
 const manifests=map.has('--manifest-chain')?JSON.parse(await readFile(map.get('--manifest-chain'),'utf8')):undefined;
 const report=await auditNativeFinalPrefixOverlap({candidate,manifests});
 if(map.has('--output')){const path=map.get('--output');check(isAbsolute(path),'Output must be absolute');
  const parent=await realpath(dirname(path)),roots=await Promise.all(['working/tmp','working/local_artifacts'].map(p=>realpath(resolve(repo,p))));
  check(norm(parent)===norm(dirname(path))&&roots.some(r=>norm(parent)===norm(r)||inside(parent,r)),'Output parent outside physical scratch');
  const raw=Buffer.from(JSON.stringify(report,null,2)+'\n'),f=await open(path,'wx');try{await f.writeFile(raw);await f.sync();}finally{await f.close();}
  console.log(JSON.stringify({status:report.status,output:path,sha256:sha(raw),hits:report.hits.length,boundaries:report.boundaries.length}));
 }else console.log(JSON.stringify(report,null,2));
}
