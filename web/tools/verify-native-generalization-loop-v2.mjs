// Pure selection and schedule fixture: no worker, model, game engine or training run.
import assert from 'node:assert/strict';
import { sealed } from './neural-posttraining-data.mjs';
import { scoreNativeGenerationDev } from './run-native-selfplay-loop-v2.mjs';
import { dataTemplate } from '../../working/tools/prepare-native-pv-generalization-loop-v2-20261119.mjs';

const openings=Array.from({length:6},(_,i)=>({id:`o${i}`,actions:i?[{type:'move',actor:'BLACK',point:[i,0]}]:[]}));
const data=dataTemplate(openings,1);
assert.equal(data.config.schedule.length,24);
assert.deepEqual(Object.values(data.splitMap.splits),['train','train','train','train','validation','validation']);
for(const [i,o] of openings.entries()){
 const rows=data.config.schedule.filter(x=>x.openingId===o.id),op=2+i%3;
 assert.deepEqual(rows.map(x=>`${x.blackProfileIndex}:${x.whiteProfileIndex}`).sort(),['0:1','1:0',`0:${op}`,`${op}:0`].sort());
}
const devOpenings=[{id:'a'},{id:'b'}],schedule=[];
for(const {id} of devOpenings)for(let op=1;op<=3;op++)for(const [b,w] of [[0,op],[op,0]])
 schedule.push({id:`${id}-${b}-${w}`,openingId:id,blackProfileIndex:b,whiteProfileIndex:w});
const cfg={openings:devOpenings,schedule};
const gate={minimumScore:8,minimumIncumbentScore:2.5,minimumM3Score:2,minimumHistoryScore:2};
const result=(p,win=true)=>{const own=p.blackProfileIndex===0?'BLACK':'WHITE',winner=win?own:own==='BLACK'?'WHITE':'BLACK';
 return {id:p.id,result:{status:'terminal',outcome:{area:winner==='BLACK'?{BLACK:2,WHITE:1}:{BLACK:1,WHITE:2},leaders:[winner]}}};};
const full=()=>schedule.map(p=>result(p));
assert.equal(scoreNativeGenerationDev(cfg,sealed({games:full()}),gate).replace_internal_best,true);
let games=full();for(const [i,p] of schedule.entries())if((p.blackProfileIndex===1||p.whiteProfileIndex===1)&&p.openingId==='a')games[i]=result(p,false);
assert.equal(scoreNativeGenerationDev(cfg,sealed({games}),gate).replace_internal_best,false,'high aggregate cannot bypass incumbent gate');
games=full();for(const [i,p] of schedule.entries())if(p.blackProfileIndex===2||p.whiteProfileIndex===2)games[i]=result(p,false);
assert.equal(scoreNativeGenerationDev(cfg,sealed({games}),gate).replace_internal_best,false,'high aggregate cannot bypass M3 gate');
games=full();games[0].result.status='timeout';assert.throws(()=>scoreNativeGenerationDev(cfg,sealed({games}),gate));
assert.throws(()=>scoreNativeGenerationDev(cfg,sealed({games:full().slice(0,11)}),gate));
const badSchedule=structuredClone(cfg);badSchedule.schedule[1]={...badSchedule.schedule[0],id:badSchedule.schedule[1].id};
assert.throws(()=>scoreNativeGenerationDev(badSchedule,sealed({games:full()}),gate));
assert.throws(()=>scoreNativeGenerationDev(cfg,sealed({games:full()}),{...gate,minimumScore:7}));
console.log('PASS generation-v2 schedule and natural-result promotion gate');
