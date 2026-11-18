// Small metadata-only fixture: no models, engine or arena are invoked.
import assert from 'node:assert/strict';
import { summarizeGames } from './report-final-evaluation-20261119.mjs';

const profiles=[{strategy:'native-pv-puct-v1'},{strategy:'native-pv-puct-v1'},
  {strategy:'minimax',depth:3},{strategy:'minimax',depth:4},{strategy:'model-free'}];
const schedule=[
  {id:'one',openingId:'a',blackProfileIndex:0,whiteProfileIndex:1},
  {id:'two',openingId:'a',blackProfileIndex:2,whiteProfileIndex:0},
  {id:'three',openingId:'b',blackProfileIndex:0,whiteProfileIndex:3},
  {id:'four',openingId:'b',blackProfileIndex:4,whiteProfileIndex:0},
  {id:'five',openingId:'b',blackProfileIndex:0,whiteProfileIndex:4},
  {id:'six',openingId:'b',blackProfileIndex:3,whiteProfileIndex:0},
  {id:'seven',openingId:'b',blackProfileIndex:0,whiteProfileIndex:1},
];
const terminal=(black,white)=>({status:'terminal',outcome:{area:{BLACK:black,WHITE:white},
  leaders:['BLACK','WHITE'].filter(k=>({BLACK:black,WHITE:white})[k]===Math.max(black,white))}});
const native=(actor,index,sim,coverage,returned,accepted)=>({actor,profileIndex:index,returnedMs:returned,acceptedActionMs:accepted,
  searchStats:{source:'PUCT_APPROX_VISITS',budget:{simulations:sim,rootCoverageComplete:coverage}}});
const games=[
  {id:'one',result:terminal(4,1),actions:[native('BLACK',0,10,true,10,11),native('WHITE',1,20,false,20,21)]},
  {id:'two',result:terminal(4,4),actions:[{actor:'BLACK',profileIndex:2,searchStats:{algorithm:'minimax',partial:false,completedDepth:3}},
    native('WHITE',0,30,true,30,31)]},
  {id:'three',result:terminal(1,4),actions:[{actor:'WHITE',profileIndex:3,searchStats:{algorithm:'minimax',partial:true,completedDepth:0}}]},
  {id:'four',result:{status:'timeout'},actions:[{actor:'BLACK',profileIndex:4,searchStats:{algorithm:'native-terminal-winning-pass'}}]},
  {id:'five',result:{status:'truncated'},actions:[]},
  {id:'six',result:null,actions:[]},
];
const out=summarizeGames(schedule,games,profiles);
assert.deepEqual(out.overall,{planned:7,natural:3,win:1,draw:1,loss:1,timeout:1,error:0,identity_error:0,no_result:0,
  illegal:0,truncated:1,in_progress:1,not_started:1});
assert.equal(out.by_opponent.old_c.planned,2);
assert.deepEqual(out.native.candidate.simulations,{count:2,p50:20,p95:30,max:30});
assert.deepEqual(out.native.candidate.returned_ms,{count:2,p50:20,p95:30,max:30});
assert.deepEqual(out.native.candidate.coverage,{complete:2,incomplete:0,unknown:0});
assert.equal(out.native.old_c.coverage.incomplete,1);
assert.equal(out.classic.minimax3_requested.full_requested_depth,1);
assert.equal(out.classic.minimax4_requested.partial,1);
assert.equal(out.gail.exact_terminal_pass_precheck,1);
const nativeBucket=()=>({sims:[],returned:[],accepted:[],coverage:{complete:0,incomplete:0,unknown:0},sources:{},accepted_after_outer_limit:0});
const classicBucket=()=>({actions:0,full_requested_depth:0,partial:0,exact_terminal_pass_precheck:0,other_or_missing:0});
const collector={native:{candidate:nativeBucket(),old_c:nativeBucket()},
  classic:{minimax3_requested:classicBucket(),minimax4_requested:classicBucket()},gail:{actions:0,exact_terminal_pass_precheck:0}};
summarizeGames(schedule,games,profiles,collector);summarizeGames(schedule,games,profiles,collector);
assert.deepEqual(collector.native.candidate.sims,[10,30,10,30]);
assert.equal(collector.classic.minimax3_requested.full_requested_depth,2);
assert.equal(collector.gail.exact_terminal_pass_precheck,2);
assert.throws(()=>summarizeGames(schedule,[{...games[0],id:'wrong'}],profiles));
assert.throws(()=>summarizeGames(schedule,[{...games[0],result:{status:'fabricated'}}],profiles));
assert.throws(()=>summarizeGames(schedule,[{...games[0],result:terminal(3,1),actions:[native('BLACK',1,10,true,10,11)]}],profiles));
console.log(JSON.stringify({status:'PASS',scope:'synthetic metadata only',planned:7,natural:3,failures:2,unfinished:2}));
