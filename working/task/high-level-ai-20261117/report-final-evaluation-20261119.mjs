// Read-only metadata summary. No engine import, inference, search or training.
import { createHash, randomUUID } from 'node:crypto';
import { link, open, readFile, realpath, stat, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';

const self=fileURLToPath(import.meta.url),repo=resolve(dirname(self),'../../..');
const expectedSpec='21afa4d9b122322c72d9a6389c2a1e8b3fa0dca034d68600fa161c6da01f5da6';
const deadline=1795034400277,start=1794998400277;
const sha=x=>createHash('sha256').update(x).digest('hex');
const norm=p=>process.platform==='win32'?resolve(p).toLowerCase():resolve(p);
const inside=(p,b)=>norm(p).startsWith(norm(b)+sep);
const check=(condition,message)=>{if(!condition)throw Error(message);};
const digest=value=>sha(JSON.stringify(value));
const keys=['planned','natural','win','draw','loss','timeout','error','identity_error','no_result','illegal','truncated','in_progress','not_started'];
const empty=()=>Object.fromEntries(keys.map(k=>[k,0]));
const oppNames=['candidate','old_c','minimax3_requested','minimax4_requested','gail'];
const settings={gridSize:11,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',
  deferTerritoryUpdates:true,protectionRule:'duel-first-unprotected-v1'};
async function physical(path){
  check(isAbsolute(path??'')&&norm(await realpath(path))===norm(path)&&(await stat(path)).isFile(),'Expected physical file: '+path);
  return readFile(path);
}
async function optional(path){try{return await physical(path);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function unseal(value){const {integrity,...body}=value??{};check(typeof integrity==='string'&&integrity===digest(body),'Corrupt checkpoint/supervisor seal');return body;}
function profile(candidate,search){return {strategy:'native-pv-puct-v1',candidatePath:candidate.path,candidateSha256:candidate.sha256,
  testOnly:false,...search};}
function expectedConfig(spec,batch){
  const openings=spec.openings.slice((batch-1)*2,batch*2).map(({id,actions})=>({id,actions}));
  const profiles=[profile(spec.eval.candidate,spec.eval.search),profile(spec.old_c,spec.eval.search),
    {strategy:'minimax',depth:3,timeLimitMs:spec.eval.opponentTimeMs},
    {strategy:'minimax',depth:4,timeLimitMs:spec.eval.opponentTimeMs},
    {strategy:'model-free',modelId:'gail-all-sizes',timeLimitMs:spec.eval.opponentTimeMs}];
  const schedule=openings.flatMap(o=>[1,2,3,4].flatMap(i=>[[0,i],[i,0]].map(([black,white])=>({
    id:`opening-${o.id}-black-${black}-white-${white}`,openingId:o.id,blackProfileIndex:black,whiteProfileIndex:white}))));
  return {schema:'lifeline-baseline-arena-v6-native-pv',description:'Fixed final evaluation; no product admission',
    settings,profiles,timeoutMs:10000,maxPlies:200,openings,schedule};
}
function quantile(values,which){
  if(!values.length)return null;const s=[...values].sort((a,b)=>a-b);
  if(which===0.5)return s.length%2?s[(s.length-1)/2]:(s[s.length/2-1]+s[s.length/2])/2;
  return s[Math.max(0,Math.ceil(which*s.length)-1)];
}
function quantiles(values){return {count:values.length,p50:quantile(values,.5),p95:quantile(values,.95),
  max:values.length?Math.max(...values):null};}
function naturalResult(result,seat){
  const area=result?.outcome?.area,leaders=result?.outcome?.leaders;
  check(area&&['BLACK','WHITE'].every(k=>Number.isInteger(area[k])&&area[k]>=0)
    &&same(leaders,['BLACK','WHITE'].filter(k=>area[k]===Math.max(area.BLACK,area.WHITE))), 'Invalid terminal score');
  return leaders.length===2?'draw':leaders[0]===seat?'win':'loss';
}
function metricAccumulator(){return {
  native:{candidate:{sims:[],returned:[],accepted:[],coverage:{complete:0,incomplete:0,unknown:0},sources:{},accepted_after_outer_limit:0},
    old_c:{sims:[],returned:[],accepted:[],coverage:{complete:0,incomplete:0,unknown:0},sources:{},accepted_after_outer_limit:0}},
  classic:{minimax3_requested:{actions:0,full_requested_depth:0,partial:0,exact_terminal_pass_precheck:0,other_or_missing:0},
    minimax4_requested:{actions:0,full_requested_depth:0,partial:0,exact_terminal_pass_precheck:0,other_or_missing:0}},
  gail:{actions:0,exact_terminal_pass_precheck:0,normal_path:'One model forward and ranking when not bypassed; a bounded root tactical screen may follow.'}};}
function mergeMetrics(target,source){
  for(const name of ['candidate','old_c']){
    const a=target.native[name],b=source.native[name];
    for(const key of ['sims','returned','accepted'])a[key].push(...b[key]);
    for(const key of Object.keys(a.coverage))a.coverage[key]+=b.coverage[key];
    for(const [key,value] of Object.entries(b.sources))a.sources[key]=(a.sources[key]??0)+value;
    a.accepted_after_outer_limit+=b.accepted_after_outer_limit;
  }
  for(const name of Object.keys(target.classic))for(const key of Object.keys(target.classic[name]))target.classic[name][key]+=source.classic[name][key];
  target.gail.actions+=source.gail.actions;target.gail.exact_terminal_pass_precheck+=source.gail.exact_terminal_pass_precheck;
}
function finishMetrics(metrics){
  for(const bucket of Object.values(metrics.native)){
    bucket.simulations=quantiles(bucket.sims);bucket.returned_ms=quantiles(bucket.returned);bucket.accepted_ms=quantiles(bucket.accepted);
    delete bucket.sims;delete bucket.returned;delete bucket.accepted;
  }
  return metrics;
}

// Unit-testable aggregation: a nonterminal/failed game never enters W/D/L.
export function summarizeGames(schedule,games,profiles,collector=null){
  check(Array.isArray(schedule)&&Array.isArray(games)&&games.length<=schedule.length&&Array.isArray(profiles),'Invalid game snapshot');
  const result={overall:empty(),by_opponent:{},by_seat:{BLACK:empty(),WHITE:empty()},by_opening:{},...metricAccumulator()};
  const inc=(counter,status,wdl)=>{counter.planned++;counter[status]++;if(wdl)counter[wdl]++;};
  for(let i=0;i<schedule.length;i++){
    const plan=schedule[i],game=games[i],seat=plan.blackProfileIndex===0?'BLACK':'WHITE';
    check([plan.blackProfileIndex,plan.whiteProfileIndex].filter(x=>x===0).length===1,'Candidate seat mismatch');
    const opp=seat==='BLACK'?plan.whiteProfileIndex:plan.blackProfileIndex,name=oppNames[opp];
    check(opp>=1&&opp<=4&&name,'Invalid opponent index');
    const byOpp=result.by_opponent[name]??=(empty()),byOpening=result.by_opening[plan.openingId]??=(empty());
    let status='not_started',wdl=null;
    if(game){
      check(game.id===plan.id&&Array.isArray(game.actions),'Checkpoint schedule/order mismatch');
      if(!game.result)status='in_progress';
      else {
        const mapping={terminal:'natural',timeout:'timeout',error:'error','identity-error':'identity_error',
          'no-result':'no_result',illegal:'illegal',truncated:'truncated'};
        status=mapping[game.result.status];check(status,'Unknown arena result status');
        if(status==='natural')wdl=naturalResult(game.result,seat);
      }
      for(const a of game.actions){
        check(['BLACK','WHITE'].includes(a.actor)&&a.profileIndex===(a.actor==='BLACK'?plan.blackProfileIndex:plan.whiteProfileIndex),
          'Action actor/profile does not match scheduled seats');
        const p=profiles[a.profileIndex],s=a.searchStats??{};
        if(p.strategy==='native-pv-puct-v1'){
          const bucket=result.native[a.profileIndex===0?'candidate':'old_c'],b=s.budget;
          for(const [key,value] of [['returned',a.returnedMs],['accepted',a.acceptedActionMs]])
            if(Number.isFinite(value)&&value>=0)bucket[key].push(value);
          if(Number.isSafeInteger(b?.simulations)&&b.simulations>=0)bucket.sims.push(b.simulations);
          bucket.coverage[b?.rootCoverageComplete===true?'complete':b?.rootCoverageComplete===false?'incomplete':'unknown']++;
          if(a.acceptedWithinResponseBudget===false)bucket.accepted_after_outer_limit++;
          const source=typeof s.source==='string'?s.source:'unknown';bucket.sources[source]=(bucket.sources[source]??0)+1;
        }else if(p.strategy==='minimax'){
          const bucket=result.classic[p.depth===3?'minimax3_requested':'minimax4_requested'];bucket.actions++;
          if(s.algorithm==='native-terminal-winning-pass')bucket.exact_terminal_pass_precheck++;
          else if(s.algorithm==='minimax'&&s.partial===false&&s.completedDepth===p.depth)bucket.full_requested_depth++;
          else if(s.algorithm==='minimax'&&s.partial===true)bucket.partial++;
          else bucket.other_or_missing++;
        }else if(p.strategy==='model-free'){
          result.gail.actions++;if(s.algorithm==='native-terminal-winning-pass')result.gail.exact_terminal_pass_precheck++;
        }
      }
    }
    for(const counter of [result.overall,byOpp,result.by_seat[seat],byOpening])inc(counter,status,wdl);
  }
  if(collector)mergeMetrics(collector,result);
  return finishMetrics(result);
}
function addCounters(target,source){for(const k of keys)target[k]+=source[k];}
function combineGroups(results,field){const out={};for(const r of results)for(const [name,values] of Object.entries(r[field]))
  addCounters(out[name]??=(empty()),values);return out;}

async function stableSnapshot(root){
  // checkpoint and progress are replaced separately; never silently read a torn file.
  for(let attempt=0;attempt<4;attempt++){
    const a=await optional(resolve(root,'checkpoint.json'));
    const [progress,supervisor,summary]=await Promise.all(['progress.json','supervisor-state.json','summary.json'].map(x=>optional(resolve(root,x))));
    const b=await optional(resolve(root,'checkpoint.json'));
    if((!a&&!b)||(a&&b&&a.equals(b)))return {checkpoint:a,progress,supervisor,summary};
  }
  throw Error('Checkpoint changed during metadata snapshot; retry later');
}
async function batchReport(spec,specPath,specHash,batch,collector){
  const root=resolve(spec.roots[`eval_${batch}`]),configExpected=expectedConfig(spec,batch);
  const [configRaw,planRaw,jobRaw]=await Promise.all(['config.json','plan.json','job.json'].map(x=>optional(resolve(root,x))));
  if(!configRaw&&!planRaw&&!jobRaw)return {batch,state:'NOT_PREPARED',summary:summarizeGames(configExpected.schedule,[],configExpected.profiles),inputs:{}};
  check(configRaw&&planRaw&&jobRaw,'Incomplete preparation; retry after config/plan/job are finalized');
  const config=JSON.parse(configRaw),plan=JSON.parse(planRaw),job=JSON.parse(jobRaw);
  check(same(config,configExpected)&&plan.schema==='lifeline-native-final-evaluation-plan-v1'&&plan.batch===batch
    &&plan.spec_sha256===specHash&&plan.config_sha256===sha(configRaw)&&plan.job_sha256===sha(jobRaw)
    &&plan.candidate_sha256===spec.eval.candidate.sha256&&plan.old_c_sha256===spec.old_c.sha256
    &&plan.games===16&&same(plan.openings,spec.openings.slice((batch-1)*2,batch*2))
    &&job.schema==='lifeline-supervised-job-v1'&&norm(job.run_root)===norm(root)&&job.absolute_deadline_epoch_ms===deadline
    &&Array.isArray(job.identity_files)&&job.identity_files.some(p=>norm(p)===norm(specPath))
    &&job.identity_files.some(p=>norm(p)===norm(resolve(root,'config.json'))),'Frozen plan/config/job mismatch');
  const windows=job.identity_files.filter(p=>p.replaceAll('\\','/').endsWith('/compute-window.json'));
  check(windows.length===1,'Missing fixed compute window identity');
  const windowRaw=await physical(windows[0]),window=JSON.parse(windowRaw);
  check(sha(windowRaw)===plan.window_sha256&&window.schema==='lifeline-authorized-compute-window-v1'
    &&window.start_epoch_ms===start&&window.deadline_epoch_ms===deadline,'Fixed window mismatch');
  const snap=await stableSnapshot(root),cp=snap.checkpoint?unseal(JSON.parse(snap.checkpoint)):null,
    progress=snap.progress?JSON.parse(snap.progress):null,supervisor=snap.supervisor?unseal(JSON.parse(snap.supervisor)):null,
    summary=snap.summary?JSON.parse(snap.summary):null;
  check(!cp||(Array.isArray(cp.games)&&cp.games.length<=16),'Invalid checkpoint game array');
  if(cp&&progress)check(progress.identity===cp.identity,'Progress/checkpoint identity mismatch');
  if(cp&&supervisor?.worker_identity)check(supervisor.worker_identity===cp.identity,'Supervisor/checkpoint identity mismatch');
  if(cp)for(const [i,g] of cp.games.entries()){
    const opening=spec.openings.find(o=>o.id===config.schedule[i].openingId);
    check(g.opening?.id===opening.id&&g.opening?.stateHash===opening.state_sha256
      &&same(g.opening.steps.map(({type,actor,point})=>({type,actor,point})),opening.actions),'Checkpoint opening metadata mismatch');
  }
  if(summary){
    check(cp&&summary.identity===cp.identity&&summary.configHash===sha(configRaw)
      &&Array.isArray(summary.games)&&summary.games.length===cp.games.length
      &&summary.games.every((g,i)=>g.id===cp.games[i].id&&g.actions===cp.games[i].actions.length&&same(g.result,cp.games[i].result)),
      'Summary/checkpoint metadata mismatch');
  }
  const grouped=summarizeGames(config.schedule,cp?.games??[],config.profiles,collector);
  const completed=supervisor?.status==='COMPLETE'&&progress?.status==='COMPLETE'&&summary
    &&progress.completed_games===16&&progress.planned_games===16&&grouped.overall.in_progress===0&&grouped.overall.not_started===0;
  if(supervisor?.status==='COMPLETE')check(completed,'Completed supervisor is inconsistent with batch evidence');
  const inputs={};for(const [name,raw] of Object.entries({config:configRaw,plan:planRaw,job:jobRaw,window:windowRaw,...snap}))if(raw)inputs[name]=sha(raw);
  return {batch,state:completed?'COMPLETE':supervisor?.status??(cp?'STARTED_NO_SUPERVISOR':'PREPARED'),
    supervisor_status:supervisor?.status??null,progress_status:progress?.status??null,
    progress_completed_games:progress?.completed_games??null,checkpoint_completed_games:16-grouped.overall.in_progress-grouped.overall.not_started,
    summary:grouped,inputs};
}
export async function reportFinalEvaluation({specPath}){
  check(isAbsolute(specPath??''),'Expected absolute spec path');const raw=await physical(specPath),spec=JSON.parse(raw);
  check(sha(raw)===expectedSpec&&spec.schema==='native-search-final-evaluation-v1'&&spec.start_epoch_ms===start
    &&spec.deadline_epoch_ms===deadline&&Array.isArray(spec.openings)&&spec.openings.length===4
    &&same(spec.eval?.opponents,['old_c','minimax3','minimax4','gail']),'Final evaluation spec differs from frozen pin');
  for(const pin of [spec.eval.candidate,spec.old_c])check(sha(await physical(pin.path))===pin.sha256,'Pinned candidate changed');
  const results=[],collector=metricAccumulator();for(const i of [1,2])results.push(await batchReport(spec,resolve(specPath),sha(raw),i,collector));
  const overall=empty();for(const b of results)addCounters(overall,b.summary.overall);
  const complete=results.every(b=>b.state==='COMPLETE');
  const failed=overall.timeout+overall.error+overall.identity_error+overall.no_result+overall.illegal+overall.truncated;
  return {schema:'lifeline-final-evaluation-metadata-summary-v1',status:complete?(failed?'COMPLETE_WITH_FAILURES':'COMPLETE_RESULTS'):'PRELIMINARY_INCOMPLETE',
    evaluation_spec_sha256:sha(raw),reporter_sha256:sha(await physical(self)),candidate:spec.eval.candidate,
    old_c:spec.old_c,deadline_epoch_ms:deadline,
    batches:results,overall,by_opponent:combineGroups(results.map(x=>x.summary),'by_opponent'),
    by_seat:combineGroups(results.map(x=>x.summary),'by_seat'),by_opening:combineGroups(results.map(x=>x.summary),'by_opening'),
    ...finishMetrics(collector),
    definitions:{planned:'32 games: four forced four-action prefixes x four opponents x two seats.',
      natural:'Natural terminal games only; W/D/L are candidate results and exclude all failures.',
      quantiles:'p50 is median; p95 is nearest-rank; measurements cover recorded accepted native actions, including incomplete games.',
      gail:'Normal path uses one model forward and ranking, possibly preceded by terminal PASS check and followed by root tactical screen; not 5s search.',
      minimax:'Requested depths 3/4; full/partial are worker-reported metadata, not independently proven depth.',
      budget:'C profiles share external 10000ms and up to 7500ms internal search; classic opponent request 7500ms is capped internally at 5000ms.'},
    limitations:['Metadata and seals only: source-pin audit and native replay are separate and are not asserted PASS.',
      'Four forced prefixes are not 32 independent openings or proof all ancestors were unseen in training.',
      'Original development timeouts are historical evidence and are not included in these 32-game reliability counts.',
      'Unexpected sleep and wall-clock effects must be assessed separately; no causal claim from this summary.']};
}
async function saveNew(path,raw){
  check(isAbsolute(path)&&['working/tmp','working/local_artifacts'].some(p=>inside(path,resolve(repo,p)))
    &&norm(await realpath(dirname(path)))===norm(dirname(path)),'Output must be a new file in physical scratch');
  const temp=path+'.'+randomUUID()+'.tmp';let f;
  try{f=await open(temp,'wx');await f.writeFile(raw);await f.sync();await f.close();f=null;await link(temp,path);}
  finally{if(f)await f.close();await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
async function main(args){
  const values={},flags=new Set();
  for(let i=0;i<args.length;i++){
    const key=args[i];if(key==='--preliminary'){check(!flags.has(key),'Duplicate flag');flags.add(key);continue;}
    check(['--spec','--output'].includes(key)&&!Object.hasOwn(values,key)&&args[i+1]!==undefined,'Invalid option');values[key]=args[++i];
  }
  const result=await reportFinalEvaluation({specPath:values['--spec']});
  if(values['--output']){
    check(result.status!=='PRELIMINARY_INCOMPLETE'||flags.has('--preliminary'),'Refusing to write incomplete result as final');
    check(result.status!=='PRELIMINARY_INCOMPLETE'||/prelim/i.test(values['--output']),'Incomplete output filename must contain prelim');
    const raw=Buffer.from(JSON.stringify(result,null,2)+'\n');await saveNew(resolve(values['--output']),raw);
    console.log(JSON.stringify({status:result.status,output:resolve(values['--output']),sha256:sha(raw)}));
  }else console.log(JSON.stringify(result));
}
if(process.argv[1]&&resolve(process.argv[1])===self){try{await main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=1;}}
