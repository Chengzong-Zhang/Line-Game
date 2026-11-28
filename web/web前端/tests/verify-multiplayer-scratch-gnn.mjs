import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { GameEngine } from '../GameEngine.js';
import { isolatedSearchEngine } from '../MultiplayerSearch.js';
import { serializeEngineState } from '../AIStateProtocol.js';
import { createResearchModel, researchRelations } from '../ResearchAI.js';
import { createMultiplayerModel, encodeMultiplayerPosition, forwardMultiplayerGnn } from '../MultiplayerModel.js';
import { restoreEngine } from '../../tools/multiplayer-data-lib.mjs';
import { linearAt, forwardScratchGnn, createScratchMultiplayerModel } from '../../tools/experiments/MultiplayerScratchGnn.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fileHash = async path => hash(await readFile(path));
const [output, mode = 'correctness', repetitions = '5'] = process.argv.slice(2);
assert(output && ['correctness', 'benchmark'].includes(mode));
const repeats = Number(repetitions); assert(Number.isInteger(repeats) && repeats >= 3);
const paths = ['../MultiplayerModel.js','../ResearchAI.js','../GameEngine.js','../AIEngine.js','../MultiplayerSearch.js',
  '../AIStateProtocol.js','../../tools/experiments/MultiplayerScratchGnn.mjs','./verify-multiplayer-scratch-gnn.mjs'];
const sourceHashes = Object.fromEntries(await Promise.all(paths.map(async file => [file, hash(await readFile(new URL(file, import.meta.url)))])));
assert.equal(sourceHashes['../MultiplayerModel.js'], '7813e04ee2d580cd13513288fcdc30ac06bd73794ad106d1b631422ab6ffd79f', 'Pin current sparse live forward oracle');
const assetDir = resolve('web/web前端/assets/research-ai/multiplayer-v1');
const manifestBytes = await readFile(resolve(assetDir, 'manifest.json'));
const spec = JSON.parse(manifestBytes).models.find(model => model.id === 'multiplayer-ultimate-v1');
const assetBytes = await readFile(resolve(assetDir, spec.asset)); assert.equal(hash(assetBytes), spec.asset_sha256);
const raw = assetBytes.buffer.slice(assetBytes.byteOffset, assetBytes.byteOffset + assetBytes.byteLength);
const inherited = createResearchModel(spec, raw), nativeHeads = inherited.applyHeads;
const reference = createMultiplayerModel(spec, raw), optimized = createScratchMultiplayerModel(spec, raw);
const backboneOnly = createScratchMultiplayerModel(spec, raw, { optimizeHeads: false });
const runtime = { GameEngine, isolatedSearchEngine }, inputs = {}, positions = [], seen = new Set();
const add = (id, state, source) => {
  const identity = hash(JSON.stringify(state)); if (seen.has(identity)) return; seen.add(identity);
  positions.push({ id, state, source, engine: restoreEngine(runtime, state) });
};
for (const path of ['local_artifacts/multiplayer-20261022/training-rollout-v1/parity-probes.json',
  'local_artifacts/multiplayer-20261022/latency/fixtures.json', 'local_artifacts/multiplayer-20261022/medium-v4-stress/fixtures.json']) {
  const bytes = await readFile(path), data = JSON.parse(bytes); inputs[path] = hash(bytes);
  const rows = Array.isArray(data) ? data : data.probes ?? data.positions;
  assert(Array.isArray(rows));
  for (const [index, row] of rows.entries()) {
    let state = row.state;
    if (!state) {
      assert(row.settings && Array.isArray(row.actions));
      const engine = isolatedSearchEngine(new GameEngine({ ...row.settings, deferTerritoryUpdates: true }));
      for (const point of row.actions) assert((point === null ? engine.skipTurn() : engine.playMove(point)).success, 'Fixture replay');
      state = serializeEngineState(engine);
    }
    add(row.id ?? `${path}/${index}`, state, path);
  }
}
for (const playerCount of [3,4,5,6]) {
  const engine = new GameEngine({ gridSize: 15, playerCount, rulesVersion: 'territory-v2', deferTerritoryUpdates: true });
  add(`p${playerCount}-s15-empty`, serializeEngineState(engine), 'native-initial');
}
const bitEqual = (actual, expected, message) => assert.deepEqual(new Uint32Array(actual.buffer, actual.byteOffset, actual.length),
  new Uint32Array(expected.buffer, expected.byteOffset, expected.length), message);
const outputsEqual = (actual, expected, message) => {
  bitEqual(actual.pointScores, expected.pointScores, `${message} all point logits`);
  assert(Object.is(actual.value, expected.value), `${message} value`);
  assert(Object.is(actual.passScore, expected.passScore), `${message} pass`);
};
const viewFor = (engine, actor) => {
  const view = Object.create(engine), union = new Set();
  for (const player of engine.activePlayers) if (player !== actor) for (const edge of engine.edges[player]) union.add(edge);
  view.edges = { ...engine.edges, ALL_OPPONENTS: union }; view._getOpponents = () => ['ALL_OPPONENTS']; return view;
};
const rows = [];
let expectedHidden, hiddenValues = 0, logitValues = 0;
inherited.applyHeads = function(hidden, nodes) { expectedHidden = hidden.slice(); return nativeHeads.call(this, hidden, nodes); };
for (const position of positions) {
  const { engine, id } = position, before = JSON.stringify(serializeEngineState(engine));
  const encoded = encodeMultiplayerPosition(engine), view = viewFor(engine, encoded.player);
  const expected = forwardMultiplayerGnn(inherited, view, encoded), hidden = expectedHidden;
  let actualHidden;
  const actual = forwardScratchGnn(inherited, view, encoded, { observeHidden(values) { actualHidden = values.slice(); } });
  bitEqual(actualHidden, hidden, `${id}: final backbone bits`); outputsEqual(actual, expected, id);
  const baseOnly = forwardScratchGnn(inherited, view, encoded, { optimizeHeads: false }); outputsEqual(baseOnly, expected, `${id}: backbone only`);
  assert.deepEqual(optimized.evaluate(engine), reference.evaluate(engine), `${id}: full evaluator and priors`);
  assert.deepEqual(backboneOnly.evaluate(engine), reference.evaluate(engine), `${id}: backbone-only evaluator and priors`);
  assert.equal(JSON.stringify(serializeEngineState(engine)), before, `${id}: caller state`);
  hiddenValues += hidden.length; logitValues += actual.pointScores.length;
  rows.push({ id, source: position.source, players: engine.playerCount, size: engine.gridSize, turn: engine.turnCount,
    points: engine.validPositions.length, legal: encoded.legal.length, allOutputsBitIdentical: true });
}
inherited.applyHeads = nativeHeads;

// Arithmetic edge probes test the exact write boundary directly, including
// offset inputs and Float32 NaN payloads. No nonfinite model is promoted.
const arithmetic = [];
for (const values of [[0,-0,0,-0],[1,-1,1e-30,-1e-30],[Infinity,-Infinity,NaN,0]]) {
  const input = new Float32Array([123,...values,456]), weight = new Float32Array([1,-1,0,-0, -0,0,1,-1]);
  const bias = new Float32Array([-0,0]), expected = new Float32Array(2), actual = new Float32Array(4);
  for (let out = 0; out < 2; out++) { let sum = bias[out]; for (let i = 0; i < 4; i++) sum += weight[out*4+i]*input[i+1]; expected[out]=sum; }
  linearAt(input,1,4,2,weight,bias,actual,1); bitEqual(actual.subarray(1,3),expected,'offset linear IEEE edge bits');
  arithmetic.push({ inputBits:[...new Uint32Array(input.buffer)], outputBits:[...new Uint32Array(expected.buffer)] });
}
const edgePosition = positions.find(position => position.engine.gridSize === 5), edgeEncoded = encodeMultiplayerPosition(edgePosition.engine);
const edgeView = viewFor(edgePosition.engine, edgeEncoded.player), exceptional = [];
for (const mode of ['signed-zero-input','nan-input','infinite-input']) {
  const encoded = { ...edgeEncoded, features: edgeEncoded.features.slice() };
  if (mode === 'signed-zero-input') encoded.features.fill(-0);
  else encoded.features[0] = mode === 'nan-input' ? NaN : Infinity;
  const expected = forwardMultiplayerGnn(inherited, edgeView, encoded), actual = forwardScratchGnn(inherited, edgeView, encoded);
  outputsEqual(actual, expected, mode); exceptional.push({ mode, equivalent: true });
}

// Single-pass decomposition is diagnostic only while other jobs may run.
// It localizes encode/legal-mask, relation construction and forward/heads; it
// is deliberately not accepted as speedup or a latency bound.
const profile = [], large = positions.filter(position => position.engine.gridSize === 15);
for (const position of large) {
  const engine = position.engine, start = performance.now(), encoded = encodeMultiplayerPosition(engine), encodeMs = performance.now()-start;
  const viewStart = performance.now(), view = viewFor(engine,encoded.player), unionViewMs = performance.now()-viewStart;
  const relationStart = performance.now(); researchRelations(view,encoded.player,true); const relationsMs = performance.now()-relationStart;
  let headsMs=0;
  inherited.applyHeads = function(hidden,nodes) { const before=performance.now(); const result=nativeHeads.call(this,hidden,nodes); headsMs+=performance.now()-before; return result; };
  const forwardStart=performance.now(); forwardMultiplayerGnn(inherited,view,encoded); const forwardMs=performance.now()-forwardStart;
  inherited.applyHeads=nativeHeads;
  profile.push({id:position.id,players:engine.playerCount,turn:engine.turnCount,points:engine.validPositions.length,
    legal:encoded.legal.length,encodeMs,unionViewMs,relationsMs,forwardMs,headsMs,backboneIncludingRelationsMs:forwardMs-headsMs});
}
const timing=[];
if(mode==='benchmark') {
  const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
  const measure=(model,engine)=>{const start=performance.now();model.evaluate(engine);return performance.now()-start;};
  for(const {id,engine} of large) {
    reference.evaluate(engine);optimized.evaluate(engine);backboneOnly.evaluate(engine);
    const before=[],after=[],backbone=[];
    for(let i=0;i<repeats;i++) {
      if(i%2){after.push(measure(optimized,engine));backbone.push(measure(backboneOnly,engine));before.push(measure(reference,engine));}
      else {before.push(measure(reference,engine));backbone.push(measure(backboneOnly,engine));after.push(measure(optimized,engine));}
    }
    timing.push({id,before,after,backbone,beforeMedian:median(before),afterMedian:median(after),backboneMedian:median(backbone),speedup:median(before)/median(after)});
  }
}
for(const [file,digest]of Object.entries(sourceHashes)) assert.equal(hash(await readFile(new URL(file,import.meta.url))),digest,'Source changed during check');
for(const [file,digest]of Object.entries(inputs))assert.equal(await fileHash(file),digest,'Fixture drift');
const report={status:'PASS_ISOLATED_SCRATCH_GNN_BIT_EQUIVALENCE',mode,sourceHashes,inputHashes:inputs,assetSha256:hash(assetBytes),manifestSha256:hash(manifestBytes),
  correctness:{positions:rows.length,hiddenValues,logitValues,rows,arithmetic,exceptional,priorsAndHeadsBitIdentical:true,inputRuleStateUnchanged:true},
  diagnosticProfile:profile,timing,repeats:mode==='benchmark'?repeats:0,command:[process.execPath,...process.argv.slice(1)],
  boundaries:['Isolated experiment only; production model/runtime/weights unchanged.','Single-pass diagnostic profile can be affected by concurrent jobs and is not speedup evidence.',
    'Even paired Node benchmarks exclude loading, Worker/browser scheduling and online search; no universal one-second guarantee.']};
await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,positions:rows.length,hiddenValues,logitValues,profilePositions:profile.length,benchmarkPairs:timing.length}));
