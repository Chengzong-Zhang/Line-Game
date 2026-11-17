import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { GameEngine } from '../GameEngine.js?v=20261029-unified-r1';
import { serializeEngineState } from '../AIStateProtocol.js?v=20261029-unified-r1';
import { saveState, restoreState } from '../AIEngine.js?v=20261029-unified-r1';

const hash = data => createHash('sha256').update(data).digest('hex');
const data=JSON.parse(readFileSync(new URL('./fixtures/multiplayer-cut-chain-defense-v1.json', import.meta.url),'utf8'));
const fixture=data.fixtures[2], variant=data.coordinateVariants.triangle;
const engine=new GameEngine({gridSize:variant.gridSize, playerCount:3, boardShape:'triangle',
 rulesVersion:'territory-v3',initialPositions:variant.initialPositions,turnOrder:['BLACK','WHITE','PURPLE'],deferTerritoryUpdates:true});
engine._isReplayingBatch=true;
for(const [i,point] of fixture.prefix.entries()) {
 const actor=i%2?'WHITE':'BLACK';
 assert.equal(engine.currentPlayer,actor,`prefix actor ${i}`);
 assert.equal((point===null ? engine.skipTurn() : engine.playMove(point)).success,true,`illegal fixture action ${i}`);
 if(i%2) {assert.equal(engine.currentPlayer,'PURPLE',`prefix actor purple ${i}`);assert.equal(engine.skipTurn().success,true,`illegal purple pass ${i}`);}
}
engine._isReplayingBatch=false;
const before=serializeEngineState(engine), inputHash=hash(JSON.stringify(before));
assert.equal(inputHash,'26a611140eaa1f0234be57530274581e6ae5c1057db168971643549467332aff','frozen input drift');
assert.equal(engine.currentPlayer,'BLACK');
assert.equal(engine.consecutiveSkips,2);
assert.equal(engine.gameOver,false);
assert.equal(engine._hasValidMoves('BLACK'),true,'must have alternative placement');

const source=readFileSync(new URL('../AIWorker.js',import.meta.url),'utf8');
const begin=source.indexOf('const TERMINAL_WINNING_PASS_WINDOW_MS = 60;');
const end=source.indexOf('\nself.onmessage =',begin);
assert.ok(begin>=0&&end>begin,'production helper source not found');
const exact=source.slice(begin,end);
assert.equal((exact.match(/function canonicalTerminalWinningPass\(/g)??[]).length,1);
const helperSource=`import { GameEngine } from ${JSON.stringify(new URL('../GameEngine.js?v=20261029-unified-r1',import.meta.url).href)};\nimport { saveState, restoreState } from ${JSON.stringify(new URL('../AIEngine.js?v=20261029-unified-r1',import.meta.url).href)};\n${exact}\nexport { canonicalTerminalWinningPass };`;
const { canonicalTerminalWinningPass }=await import('data:text/javascript;base64,'+Buffer.from(helperSource).toString('base64'));
let clock=0, updates=0, areas=null, observedWinner=null;
const originalUpdate=GameEngine.prototype._updateTerritories;
GameEngine.prototype._updateTerritories=function(...args) {
 const result=originalUpdate.apply(this,args);
 if(this.gameOver) {
  updates++;
  areas=Object.fromEntries(this.activePlayers.map(player=>[player,this.cachedTerritories[player].area]));
  const max=Math.max(...Object.values(areas));
  const winners=Object.keys(areas).filter(player=>areas[player]===max);
  observedWinner=winners.length===1?winners[0]:'DRAW';
  clock=61;
 }
 return result;
};
let actual;
try {actual=canonicalTerminalWinningPass(engine,'BLACK',()=>clock);}
finally {GameEngine.prototype._updateTerritories=originalUpdate;}
assert.equal(updates,1,'terminal score instrumentation did not trigger exactly once');
assert.deepEqual(areas,{BLACK:21,WHITE:11,PURPLE:1},'native terminal areas differ');
assert.equal(observedWinner,'BLACK','terminal winner is not uniquely BLACK');
assert.equal(clock,61,'clock did not advance after terminal score');
assert.deepEqual(serializeEngineState(engine),before,'helper mutated live source');
console.log(JSON.stringify({stage:'completed-native-score',inputHash,workerSha256:hash(source),helperFunctionSourceSha256:hash(exact),
 fixtureSha256:hash(readFileSync(new URL('./fixtures/multiplayer-cut-chain-defense-v1.json',import.meta.url))),
 updates,clock,areas,winner:observedWinner,actual,expected:{point:null,type:'pass',score:1000000}}));
assert.deepEqual(actual,{point:null,type:'pass',score:1000000},'already completed unique-winning terminal PASS must not be discarded after the scoring deadline');
console.log('PASS: completed unique-winning terminal score remains publishable');
