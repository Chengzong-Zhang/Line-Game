// Read-only metadata aggregation; no model, native engine, search or replay.
import {createHash} from 'node:crypto';
import {readFile,writeFile,realpath} from 'node:fs/promises';
import {resolve,dirname,isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {summarizeGames} from '../task/high-level-ai-20261117/report-final-evaluation-20261119.mjs';
const check=(x,m)=>{if(!x)throw Error(m)},sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const b76='b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637',d0='d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15';
const expectedWindow='1f7d069d9b77fa955ea70903a211fdc4c1145b42f654362a8e1697fd1e2a2111',start=1795097873219,deadline=1795133873219;
const read=async p=>readFile(p),optional=async p=>{try{return await read(p)}catch(e){if(e.code==='ENOENT')return null;throw e}};
const unseal=x=>{const {integrity,...body}=x??{};check(typeof integrity==='string'&&integrity===digest(body),'Invalid checkpoint/supervisor seal');return body};
const classify=(o,s,p)=>{const complete=o.planned===8&&o.in_progress===0&&o.not_started===0&&s?.status==='COMPLETE'&&p?.status==='COMPLETE'&&p.completed_games===8&&p.planned_games===8;return !complete?'PARTIAL':o.natural===8?'COMPLETE_EIGHT_NATURAL_GAMES':'COMPLETE_EIGHT_RESULTS_INCLUDING_FAILURES'};
const expectedSchedule=openings=>openings.flatMap(({id})=>[1,2].flatMap(op=>[[0,op],[op,0]].map(([b,w])=>({id:`opening-${id}-black-${b}-white-${w}`,openingId:id,blackProfileIndex:b,whiteProfileIndex:w}))));
async function snapshot(root){for(let i=0;i<4;i++){const a=await optional(resolve(root,'checkpoint.json'));const [p,s]=await Promise.all(['progress.json','supervisor-state.json'].map(n=>optional(resolve(root,n))));const b=await optional(resolve(root,'checkpoint.json'));if((!a&&!b)||(a&&b&&a.equals(b)))return {checkpoint:a,progress:p,supervisor:s}}throw Error('Checkpoint changed during snapshot; retry')}
function rename(summary){summary.by_opponent.d0_parent=summary.by_opponent.old_c;delete summary.by_opponent.old_c;summary.native.d0_parent=summary.native.old_c;delete summary.native.old_c;return summary}
function validateConfig(c,o){
 check(c.schema==='lifeline-baseline-arena-v6-native-pv'&&o.seed===20261123&&Array.isArray(c.openings)&&c.openings.length===2&&same(c.openings,o.openings)&&new Set(c.openings.map(x=>x.id)).size===2&&c.openings.every(x=>Array.isArray(x.actions)&&x.actions.length===4)&&same(c.schedule,expectedSchedule(c.openings)),'Invalid openings or eight-game schedule');
 const [a,b,m]=c.profiles??[];check(c.profiles?.length===3&&a.candidateSha256===b76&&b.candidateSha256===d0,'Candidate mismatch');
 const expected={strategy:'native-pv-puct-v1',testOnly:false,timeLimitMs:10000,searchTimeMs:7500,maxSimulations:1024,maxNodes:2048,maxDepth:16,cPuct:1.4,priorMix:0.05,proofTimeMs:75};
 for(const x of [a,b])check(Object.entries(expected).every(([k,v])=>x[k]===v)&&isAbsolute(x.candidatePath),'Native profile mismatch');
 check(m.strategy==='minimax'&&m.depth===3&&m.timeLimitMs===7500&&c.timeoutMs===10000&&c.maxPlies===200,'Opponent or arena budget mismatch');
}
async function report(root){
 const files=['plan.json','config.json','job.json','openings.json'];const raw=Object.fromEntries(await Promise.all(files.map(async n=>[n,await read(resolve(root,n))])));const [p,c,j,o]=files.map(n=>JSON.parse(raw[n]));
 check(p.schema==='lifeline-defense-quality-transfer-followup-plan-v1'&&p.seed===20261123&&p.config_sha256===sha(raw['config.json'])&&p.job_sha256===sha(raw['job.json'])&&p.openings_sha256===sha(raw['openings.json']),'Plan hash mismatch');validateConfig(c,o);
 check(j.schema==='lifeline-supervised-job-v1'&&resolve(j.run_root)===root&&j.absolute_deadline_epoch_ms===deadline&&p.deadline_epoch_ms===deadline&&p.window_start_epoch_ms===start&&p.window_sha256===expectedWindow&&Array.isArray(j.identity_files)&&j.identity_files.some(x=>resolve(x)===resolve(root,'config.json'))&&j.identity_files.some(x=>resolve(x)===resolve(root,'openings.json'))&&j.identity_files.some(x=>resolve(x)===resolve(p.window_path)),'Job identity/deadline mismatch');
 check(Array.isArray(j.command)&&j.command.length===6&&j.command[1]?.replaceAll('\\','/').endsWith('/web/tools/run-ai-baseline-arena-20261117.mjs')&&j.command[2]==='--config'&&resolve(j.command[3])===resolve(root,'config.json')&&j.command[4]==='--run-root'&&resolve(j.command[5])===root,'Job command mismatch');
 for(const x of c.profiles.slice(0,2))check(p.source_hashes?.[x.candidatePath]===x.candidateSha256&&sha(await read(x.candidatePath))===x.candidateSha256,'Candidate source identity mismatch');
 const windowRaw=await read(p.window_path),w=JSON.parse(windowRaw);check(sha(windowRaw)===expectedWindow&&w.start_epoch_ms===start&&w.deadline_epoch_ms===deadline&&w.max_wall_ms===36000000,'Window mismatch');
 const sn=await snapshot(root),cp=sn.checkpoint?unseal(JSON.parse(sn.checkpoint)):null,progress=sn.progress?JSON.parse(sn.progress):null,sup=sn.supervisor?unseal(JSON.parse(sn.supervisor)):null;
 check(!cp||Array.isArray(cp.games)&&cp.games.length<=8,'Invalid checkpoint');check(!cp||!progress||cp.identity===progress.identity,'Progress identity mismatch');check(!cp||!sup?.worker_identity||cp.identity===sup.worker_identity,'Supervisor worker identity mismatch');check(!sup||sup.deadline_epoch_ms<=deadline,'Supervisor deadline mismatch');
 if(cp)for(const [i,g] of cp.games.entries()){const opening=c.openings.find(x=>x.id===c.schedule[i]?.openingId),detail=o.details[c.openings.findIndex(x=>x.id===opening?.id)];check(opening&&g.opening?.id===opening.id&&g.opening.stateHash===detail?.state_sha256&&same(g.opening.steps.map(({type,actor,point})=>({type,actor,point})),opening.actions),'Checkpoint opening mismatch')}
 const summary=rename(summarizeGames(c.schedule,cp?.games??[],c.profiles));const status=classify(summary.overall,sup,progress);
 if(sup?.status==='COMPLETE')check(status!=='PARTIAL','Completed supervisor inconsistent with checkpoint/progress');
 const hashes={};for(const [k,v] of Object.entries({...raw,window:windowRaw,...sn}))if(v)hashes[k]=sha(v);
 return {schema:'lifeline-native-pv-followup-screen-metadata-v1',status,root,inputs_sha256:hashes,supervisor_status:sup?.status??null,progress_status:progress?.status??null,summary,limitations:['Metadata only; no independent native replay or model verification.','Partial snapshots can contain separately replaced checkpoint and progress; status remains PARTIAL until both and supervisor indicate completion.','Two filtered openings are a conditional screen, not formal strength or product admission.','Only natural terminal games enter W/D/L.','Minimax requests 7500ms; arena caps the request internally at 5000ms.']};
}
async function main(args){
 if(args.length===1&&args[0]==='--check-static'){
  const openings=[{id:'a',actions:[1,2,3,4]},{id:'b',actions:[1,2,3,4]}],schedule=expectedSchedule(openings),profiles=[{strategy:'native-pv-puct-v1'},{strategy:'native-pv-puct-v1'},{strategy:'minimax',depth:3}];
  const games=schedule.map((x,i)=>({id:x.id,actions:[],result:{status:i===0?'timeout':'terminal',outcome:{area:{BLACK:1,WHITE:0},leaders:['BLACK']}}}));
  const s=rename(summarizeGames(schedule,games,profiles));const done={status:'COMPLETE'},p={status:'COMPLETE',completed_games:8,planned_games:8};
  check(s.overall.natural===7&&s.overall.timeout===1&&s.overall.win+s.overall.draw+s.overall.loss===7&&s.by_opponent.d0_parent&&s.native.d0_parent&&!Object.hasOwn(s.native,'old_c')&&classify(s.overall,done,p)==='COMPLETE_EIGHT_RESULTS_INCLUDING_FAILURES'&&classify({...s.overall,natural:8},done,p)==='COMPLETE_EIGHT_NATURAL_GAMES'&&classify(s.overall,done,{...p,status:'RUNNING'})==='PARTIAL','Static summary checks failed');console.log('PASS pure metadata fixture');return;
 }
 check(args.length===4&&args[0]==='--root'&&args[2]==='--output'&&isAbsolute(args[1])&&isAbsolute(args[3]),'Usage: --root ABS_SCREEN --output ABS_NEW_JSON');
 const root=await realpath(args[1]),outParent=await realpath(dirname(args[3])),out=resolve(outParent,args[3].split(/[\\/]/).at(-1)),rel=relative(root,out);check(rel!==''&&rel!=='..'&&!(!rel.startsWith(`..${sep}`)&&!isAbsolute(rel)),'Output must be outside live screen root');
 const result=await report(root),bytes=Buffer.from(JSON.stringify(result,null,2)+'\n');await writeFile(out,bytes,{flag:'wx'});console.log(JSON.stringify({status:result.status,output:out,sha256:sha(bytes),overall:result.summary.overall}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{await main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}}
