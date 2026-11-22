import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { GameEngine } from '../../web/web前端/GameEngine.js';
import { serializeEngineState } from '../../web/web前端/AIStateProtocol.js';
import { probeCutResponses, probeAfterCandidate } from '../../web/tools/native-cut-response-probe-v1.mjs';
import { analyzeRootStructure } from '../../web/tools/native-root-structure-analysis-v1.mjs';
assert(process.argv.length <= 3 && (process.argv[2] === undefined || process.argv[2] === '--write'), 'Use default stdout or --write');
const sha=b=>createHash('sha256').update(b).digest('hex'), digest=x=>sha(JSON.stringify(x));
const root=resolve('working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/final-transfer-v3-20261122');
const read=async p=>{const raw=await readFile(p);return {raw,value:JSON.parse(raw),sha256:sha(raw)}};
const snapshotPath='working/tmp/high-level-ai-20261117/loss-diagnostic-b-9baf86914a610df38ac16e70aad224cc47f3043bb253be73938c2cd83c0ea9b2.json';
const snap=await read(snapshotPath), config=await read(resolve(root,'batch-b/config.json'));
assert.equal(snap.sha256,'9baf86914a610df38ac16e70aad224cc47f3043bb253be73938c2cd83c0ea9b2');
const {integrity,...cp}=snap.value;assert.equal(integrity,digest(cp));
assert.equal(cp.units,cp.games.reduce((n,g)=>n+g.actions.length+(g.result?1:0),0));
const sources={};for(const p of ['working/tools/report-native-structure-feedback-20261122.mjs','web/tools/native-cut-response-probe-v1.mjs','web/tools/native-root-structure-analysis-v1.mjs','web/web前端/GameEngine.js','web/web前端/AIStateProtocol.js'])sources[p]=sha(await readFile(p));
const start=performance.now();
const settings=size=>({gridSize:size,playerCount:2,boardShape:'triangle',rulesVersion:'territory-v3',rootMode:'classic',rootRulesVersion:'root-v1',protectionRule:'duel-first-unprotected-v1',deferTerritoryUpdates:true});
const make=(size,moves)=>{const e=new GameEngine(settings(size));e._isReplayingBatch=true;for(const p of moves)assert(e.playMove(p).success);return e};
const short=a=>({type:a.type,point:a.point});
const summarize=(r,player,actual=null)=>{
 const values=r.rows.map(row=>({action:row.action,nodes:row.perPlayer[player].nodes.removed.length,rootedNodes:row.perPlayer[player].rootedNodes.removed.length}));
 const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
 const max=key=>values.length?Math.max(...values.map(v=>v[key])):null;
 const observed=actual?values.find(x=>JSON.stringify(x.action)===JSON.stringify(actual)):null;
 return {status:r.status,sourceHash:r.sourceHash,candidate:r.candidate,replyActor:r.replyActor,completed:r.rows.length,totalLegal:r.totalLegal,elapsedMs:r.elapsedMs,
  nodes:{max_observed:max('nodes'),mean_observed:mean(values.map(x=>x.nodes)),max_actions:max('nodes') > 0 ? values.filter(x=>x.nodes===max('nodes')).map(x=>x.action) : [],max_action_count:values.filter(x=>x.nodes===max('nodes')).length},
  rootedNodes:{max_observed:max('rootedNodes'),mean_observed:mean(values.map(x=>x.rootedNodes)),max_actions:max('rootedNodes') > 0 ? values.filter(x=>x.rootedNodes===max('rootedNodes')).map(x=>x.action) : [],max_action_count:values.filter(x=>x.rootedNodes===max('rootedNodes')).length},
  actual_next:actual?{action:actual,found:!!observed,nodes:observed?.nodes??null,rootedNodes:observed?.rootedNodes??null,
   among_max_observed:observed ? observed.rootedNodes===max('rootedNodes') : null}:null};
};
const chainPrefix=[[0,3],[4,0],[0,7],[7,0],[5,3],[5,0],[2,6],[1,3],[6,1],[1,2],[3,0]],chain=make(9,chainPrefix);
const choices=[];for(const p of [[0,5],[5,2]]){const res=probeAfterCandidate(chain,{type:'move',point:p},{timeMs:1000});const target=res.rows.find(x=>x.action.point?.join(',')==='3,1');choices.push({...summarize(res,'WHITE'),reply_3_1:target?{white_nodes_removed:target.perPlayer.WHITE.nodes.removed,white_rooted_nodes_removed:target.perPlayer.WHITE.rootedNodes.removed}:null});}
const sharedPrefix=[[0,7],[4,4],[5,0],[0,8]],redundantPrefix=[[0,1],[6,2],[0,3],[1,2],[2,0],[4,2],[4,1],[3,2],[1,3],[3,4],[3,1],[3,5]];
const examples=[];for(const [name,prefix,point] of [['shared_cut',sharedPrefix,[5,3]],['redundant_cut',redundantPrefix,[3,3]]]){
 const e=make(9,prefix),r=probeCutResponses(e,{timeMs:1000}),row=r.rows.find(x=>x.action.point?.join(',')===point.join(','));
 examples.push({name,prefix_sha256:digest(prefix),position_sha256:digest(serializeEngineState(e)),status:r.status,completed:r.rows.length,totalLegal:r.totalLegal,elapsedMs:r.elapsedMs,action:{type:'move',point},observed:!!row,white:row?{removed_nodes:row.perPlayer.WHITE.nodes.removed,removed_rooted_nodes:row.perPlayer.WHITE.rootedNodes.removed,removed_intact_edges:row.perPlayer.WHITE.intactEdges.removed}:null});
}
const id='opening-final-transfer-4-black-0-white-2',i=cp.games.findIndex(g=>g.id===id);assert(i>=0);const g=cp.games[i],plan=config.value.schedule[i];
assert.equal(plan.id,id);assert.equal(plan.blackProfileIndex,0);assert.equal(plan.whiteProfileIndex,2);assert.equal(g.result.status,'terminal');assert.equal(g.result.outcome.leaders[0],'WHITE');
const opening=config.value.openings.find(x=>x.id===plan.openingId);assert.equal(opening.id,'final-transfer-4');
const e=new GameEngine(config.value.settings);e._isReplayingBatch=true;
function apply(a){assert.equal(e.currentPlayer,a.actor);assert.equal(digest(serializeEngineState(e)),a.before);const z=a.type==='move'?e.playMove(a.point):a.type==='pass'?e.skipTurn():null;assert(z?.success);assert.equal(digest(serializeEngineState(e)),a.after);}
for(const [j,a] of g.opening.steps.entries()){assert.deepEqual(short(a),short(opening.actions[j]));assert.equal(a.actor,opening.actions[j].actor);apply(a);}
assert.equal(digest(serializeEngineState(e)),g.opening.stateHash);
for(const a of g.actions.slice(0,16))apply(a);
const choice=g.actions[16],actual=g.actions[17];assert.equal(choice.actor,'BLACK');assert.equal(choice.profileIndex,0);assert.equal(digest(serializeEngineState(e)),choice.before);
const positionHash=digest(serializeEngineState(e)),rootedCount=player=>{
 const ps=e._getPlayerStates(player),nodes=e.validPositions.filter(p=>e._getState(p)===ps.node).map(p=>p.join(','));
 const lines=e.validPositions.filter(p=>e._getState(p)===ps.line).map(p=>p.join(',')),adj=new Map();
 for(const edge of e.edges[player]){const [a,b]=edge.split('|'),pts=[a,b].map(x=>x.split(',').map(Number)),line=e.getLinePoints(...pts);
  if(!pts.every(p=>e._getState(p)===ps.node)||!line.length||!line.every(p=>[ps.node,ps.line].includes(e._getState(p))))continue;
  for(const [x,y] of [[a,b],[b,a]]){if(!adj.has(x))adj.set(x,[]);adj.get(x).push(y);}}
 const seen=new Set(e.getRoots(player).map(p=>p.join(',')).filter(x=>nodes.includes(x))),queue=[...seen];for(let j=0;j<queue.length;j++)for(const v of adj.get(queue[j])??[])if(!seen.has(v)){seen.add(v);queue.push(v);}
 return {nodes:nodes.length,lines:lines.length,logical_edges:e.edges[player].size,rooted_nodes:seen.size};};
const material=Object.fromEntries(e.activePlayers.map(p=>[p,rootedCount(p)]));
const analysis=analyzeRootStructure(e);
const structure=Object.fromEntries(e.activePlayers.map(p=>{const v=analysis.players[p],maximum=Math.max(0,...v.pointFailures.map(x=>x.disconnectedNodeCount));
 assert.equal(v.rootConnectedNodes.length,material[p].rooted_nodes);
 return [p,{rootConnectedNodes:v.rootConnectedNodes.length,maxHypotheticalPointLost:maximum,criticalPoints:maximum ? v.pointFailures.filter(x=>x.disconnectedNodeCount===maximum).map(x=>x.point) : [],rootBridgeCount:v.edgeFailures.filter(x=>x.isRootBridge).length}];}));
const rootProbe=probeCutResponses(e,{timeMs:1000}),replyProbe=probeAfterCandidate(e,short(choice),{timeMs:1000});
assert.equal(replyProbe.sourceHash,choice.before);assert.equal(e.currentPlayer,'BLACK');assert.equal(digest(serializeEngineState(e)),positionHash);
const actualSummary=short(actual), replies=summarize(replyProbe,'BLACK',actualSummary);
// Verify recorded choice and next move hashes on a separate fresh replay of this captured state.
apply(choice);assert.equal(digest(serializeEngineState(e)),choice.after);assert.equal(actual.before,choice.after);assert.equal(e.currentPlayer,actual.actor);
const firstAfter=digest(serializeEngineState(e));apply(actual);assert.equal(digest(serializeEngineState(e)),actual.after);
const final={schema:'lifeline-structure-feedback-diagnostic-v1',created:new Date().toISOString(),command:'node working/tools/report-native-structure-feedback-20261122.mjs',
 scope:'Native rules only, no model, search, training, proof of best move or independent strength result.', source_hashes:sources,
 snapshot_sha256:snap.sha256,config_sha256:config.sha256,
 chain:{prefix_sha256:digest(chainPrefix),position_sha256:digest(serializeEngineState(chain)),choices},examples,
 final_case:{game_id:id,batch:'b',opening:opening.id,prefix_length:g.opening.steps.length,after_prefix_actions_replayed:16,recorded_action_index_after_prefix:17,
 opening_state_sha256:g.opening.stateHash,case_prefix_sha256:digest({opening:g.opening.steps,actions:g.actions.slice(0,16)}),before_sha256:positionHash,
 chosen:short(choice),chosen_after_sha256:firstAfter,actual_next:actualSummary,actual_next_actor:actual.actor,actual_next_after_sha256:actual.after,material_before:material,root_structure:{kind:analysis.kind,operations:analysis.operations,players:structure,limitation:'Hypothetical point removal is not a legal move; point loss excludes directly removed node.'},
 root_enumeration:summarize(rootProbe,'BLACK'),candidate_replies:replies},
 wall_ms:performance.now()-start,limitations:['Existing cases are selected diagnostics, not independent holdout or winning-move proof.','Maxima and means are over completed rows only; if partial they are not complete worst cases.','Each probe has a separate cooperative 1000 ms budget; one native operation may overrun.','Same native engine used to replay and probe.','No human feedback was bound to a model or these examples.']};
const path='working/docs/verification/high-level-ai-20261117/NATIVE-STRUCTURE-FEEDBACK-20261122';
const table=choices.map(x=>`| ${JSON.stringify(x.candidate.point)} | ${x.status} | ${x.completed}/${x.totalLegal} | ${x.nodes.max_observed}/${x.nodes.mean_observed?.toFixed(3)} | ${x.rootedNodes.max_observed}/${x.rootedNodes.mean_observed?.toFixed(3)} | ${x.elapsedMs.toFixed(1)} |`).join('\n');
const md=`# 真实规则结构诊断（2026-11-22）\n\n这是既有已观察局面的诊断，不是强度测评或最佳走法证明；未运行模型、搜索或训练。规则与重放使用同一原生引擎。每次 probe 单独使用 1000 ms 合作式预算，单次原生操作可能越限；未完成时最大值和均值只覆盖已处理回复。\n\n## G9 已记录连通性局面\n\n前缀 SHA-256 \`${final.chain.prefix_sha256}\`，局面 SHA-256 \`${final.chain.position_sha256}\`。候选后对真实下一行动方全部已处理合法回复（含 PASS）统计白方损失：\n\n| 白方候选 | 状态 | 回复完成/合法 | 节点最大/平均损失 | 根连通节点最大/平均损失 | 毫秒 |\n|---|---|---:|---:|---:|---:|\n${table}\n\n候选 [0,5] 后的 [3,1] 实际规则反击：白方失去节点 ${JSON.stringify(choices[0].reply_3_1?.white_nodes_removed)}。 [5,2] 是同一历史测试的防守对照，不证明该着法最优或必胜。\n\n## 共用切点与冗余\n\n${examples.map(x=>`- ${x.name}：动作 ${JSON.stringify(x.action.point)}，${x.status}，已检查 ${x.completed}/${x.totalLegal}；白方完整边删除 ${JSON.stringify(x.white?.removed_intact_edges)}，白方节点删除 ${JSON.stringify(x.white?.removed_nodes)}，根连通节点删除 ${JSON.stringify(x.white?.removed_rooted_nodes)}。前缀 SHA \`${x.prefix_sha256}\`。`).join('\n')}\n\n## 冻结终评败局局部\n\n${id}，前缀4手后已重放16手；第17手前 SHA \`${positionHash}\`，选择 ${JSON.stringify(short(choice))} 后 SHA \`${firstAfter}\`。已逐手核对 actor 和 before/after，真实下一手 ${JSON.stringify(actualSummary)}（${actual.actor}），其后 SHA \`${actual.after}\`。\n\n记录动作后的回复检查：${replies.status}，${replies.completed}/${replies.totalLegal}；黑方节点最大/平均损失 ${replies.nodes.max_observed}/${replies.nodes.mean_observed?.toFixed(3)}，根连通节点最大/平均损失 ${replies.rootedNodes.max_observed}/${replies.rootedNodes.mean_observed?.toFixed(3)}；观察到的最大根连通节点损失动作 ${replies.rootedNodes.max_observed===0?'均为0，全部已检查回复并列':JSON.stringify(replies.rootedNodes.max_actions)}。真实下一手是否在观察到的最大集合：${replies.actual_next?.among_max_observed}（找到：${replies.actual_next?.found}）；最大值为0时这一并列不表示实际下一手造成切断。原始回复枚举状态 ${rootProbe.status}，${rootProbe.rows.length}/${rootProbe.totalLegal}。根结构假设分析 ${JSON.stringify(structure)}：假设移除点不代表合法切断，且假设点本身为节点时其自身不计入失根数；完整材料统计、来源 SHA 和限制见同名 JSON。\n\n复现：\`node working/tools/report-native-structure-feedback-20261122.mjs\`。冻结快照 SHA \`${snap.sha256}\`；完整原始轨迹保留本机。\n`;
if(process.argv[2]==='--write'){await writeFile(path+'.json',JSON.stringify(final,null,2)+'\n',{flag:'wx'});await writeFile(path+'.md',md,{flag:'wx'});}
console.log(JSON.stringify(final,null,2));
