import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { createResearchModel } from '../web前端/ResearchAI.js';
import { loadModelFreeModel, ModelFreeAI } from '../web前端/ModelFreeAI.js';

// Bounded compatibility trial; never invokes search, training, or model promotion.
const started = performance.now();
const root = process.cwd();
const out = resolve(root, 'working/tmp/high-level-ai-20261117/neural-compatibility-v2');
const doc = resolve(root, 'working/docs/verification/high-level-ai-20261117');
const assets = resolve(root, 'web/web前端/assets/research-ai');
const routesPath = resolve(doc, 'EXISTING-AI-ROUTES.json');
const checkpointPath = resolve(root, 'working/tmp/high-level-ai-20261117/arena/g11-pilot-20261117-v1/checkpoint.json');
const readJson = async p => JSON.parse(await readFile(p, 'utf8'));
const hash = b => createHash('sha256').update(b).digest('hex');
const digest = x => hash(JSON.stringify(x));
const canonical = x => JSON.stringify(x, (_, v) => ArrayBuffer.isView(v) ? Array.from(v) : v);
const routesBytes = await readFile(routesPath);
const routes = JSON.parse(routesBytes);
const checkpointBytes = await readFile(checkpointPath);
const cp = JSON.parse(checkpointBytes);
const { integrity, ...cpBody } = cp;
assert.equal(integrity, digest(cpBody), 'pilot checkpoint integrity');
const records = routes.models.filter(x => ['manifest.json','transfer-v1/manifest.json','model-free-manifest.json'].includes(x.manifest));
assert.equal(records.length, 17);
assert.equal(new Set(records.map(x => x.id)).size, 17);
const manifestNames = [...new Set(records.map(x => x.manifest))];
const manifests = Object.fromEntries(await Promise.all(manifestNames.map(async n => [n, await readJson(resolve(assets,n))])));
const allowed = new Set([resolve(assets,'model-free-manifest.json'), ...records.filter(r => r.manifest === 'model-free-manifest.json').map(r => resolve(assets,r.asset))].map(p => pathToFileURL(p).href));
globalThis.crypto ??= webcrypto;
globalThis.fetch = async u => {
  const href = String(u);
  if (!allowed.has(href)) throw new Error(`fetch denied: ${href}`);
  return new Response(await readFile(new URL(href)));
};
const settings = {gridSize:11, playerCount:2, boardShape:'triangle', rulesVersion:'territory-v3', rootMode:'classic', deferTerritoryUpdates:true};
const game = new GameEngine(settings);
const actions = cp.games[0].actions;
assert.ok(actions.length >= 4);
const chosen = new Map([[0,'opening-black'],[1,'opening-white'],[Math.floor(actions.length/2),'midgame'],[actions.length-1,'near-terminal']]);
const states = [];
for (let n=0; n<=actions.length; n++) {
  if (chosen.has(n)) {
    assert.equal(game.gameOver, false);
    const state = serializeEngineState(game);
    assert.equal(game.validPositions.length,66);
    const points = game.validPositions.map(p => JSON.stringify(p));
    assert.equal(new Set(points).size, 66);
    const legal = game.getLegalMoves().map(m=>game._keyToIdx.get(m.point.join(','))).sort((a,b)=>a-b);
    assert.ok(legal.every(i => Number.isInteger(i) && i >= 0 && i < 66));
    assert.equal(new Set(legal).size, legal.length);
    legal.push(66);
    states.push({name:chosen.get(n),prefix:n,state,legal,positions:game.validPositions.map(p=>[...p])});
  }
  if (n===actions.length) break;
  const a = actions[n];
  assert.equal(a.actor, game.currentPlayer);
  assert.equal(digest(serializeEngineState(game)), a.before);
  if (a.type==='move') assert.ok(game.getLegalMoves().some(m=>canonical(m.point)===canonical(a.point)));
  const result = a.type === 'pass' ? game.skipTurn() : game.playMove(a.point);
  assert.ok(result.success);
  assert.equal(digest(serializeEngineState(game)),a.after);
}
// The pilot's only PASS is terminal. Branch from its real legal prefix with one native PASS.
const branchPrefix = Math.floor(actions.length / 2);
const branch = new GameEngine(settings);
for (const a of actions.slice(0, branchPrefix)) {
  const result = a.type === 'pass' ? branch.skipTurn() : branch.playMove(a.point);
  assert.ok(result.success);
}
assert.equal(branch.consecutiveSkips, 0);
assert.ok(branch.skipTurn().success);
assert.equal(branch.gameOver, false);
const branchState = serializeEngineState(branch);
const branchLegal = branch.getLegalMoves().map(m => branch._keyToIdx.get(m.point.join(','))).sort((a, b) => a - b);
branchLegal.push(66);
states.push({name:'after-pass-branch',prefix:branchPrefix,extraPass:true,state:branchState,legal:branchLegal,positions:branch.validPositions.map(p=>[...p])});
assert.ok(states.some(s=>s.state.currentPlayer==='BLACK') && states.some(s=>s.state.currentPlayer==='WHITE'));
assert.ok(states.some(s => s.state.historyHashes.length > 0));
assert.ok(states.some(s => s.state.consecutiveSkips > 0));
const replay = (prefix, extraPass) => {
  const e = new GameEngine(settings);
  for (const a of actions.slice(0, prefix)) {
    assert.equal(a.actor, e.currentPlayer);
    const result = a.type === 'pass' ? e.skipTurn() : e.playMove(a.point);
    assert.ok(result.success);
  }
  if(extraPass) assert.ok(e.skipTurn().success);
  return e;
};
await mkdir(out, { recursive: false });
await writeFile(resolve(out,'states.json'),JSON.stringify({checkpoint_sha256:hash(checkpointBytes), settings, states},null,2)+'\n');
const results=[];
for (const record of records) {
  let model;
  let loadError = null;
  const raw = await readFile(resolve(assets, record.asset));
  const spec=manifests[record.manifest].models.find(s=>s.id===record.id);
  assert.ok(spec);
  assert.equal(spec.asset, record.asset);
  assert.equal(hash(raw), record.expected_sha256);
  assert.equal(spec.asset_sha256, record.expected_sha256);
  try {
    if (record.manifest === 'model-free-manifest.json') {
      model = await loadModelFreeModel(record.id);
    } else {
      const data = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
      model = createResearchModel(spec, data);
    }
    assert.equal(model.spec.id, record.id);
  } catch (error) {
    loadError = String(error.stack || error);
  }
  for (const s of states) {
    const errors = [];
    const e = replay(s.prefix, s.extraPass);
    let first = null;
    let second = null;
    let top = null;
    try {
      assert.equal(canonical(serializeEngineState(e)),canonical(s.state),'replay state');
      if (loadError) throw new Error(loadError);
      const before = canonical(serializeEngineState(e));
      first = model.evaluate(e);
      second = model.evaluate(e);
      assert.equal(canonical(serializeEngineState(e)),before,'source state mutated');
      assert.equal(canonical(first),canonical(second),'repeat differs');
      const priors = first.priors;
      const indices = priors.map(p => p.actionIndex);
      assert.equal(new Set(indices).size,indices.length,'duplicate indices');
      const legacy = record.manifest !== 'model-free-manifest.json' && !spec.action_contract?.pass;
      let declared = s.legal;
      if (legacy && s.legal.length > 1) declared = s.legal.filter(i => i !== 66);
      assert.deepEqual([...indices].sort((a,b)=>a-b),declared,'declared legal root mask');
      for(const p of priors) {
        assert.ok(Number.isFinite(p.prior)&&p.prior>=0&&p.prior<=1,'prior finite/range');
        assert.ok(Number.isInteger(p.actionIndex)&&p.actionIndex>=0&&p.actionIndex<=66);
        assert.deepEqual(p.point,p.actionIndex===66?null:s.positions[p.actionIndex]);
        assert.equal(p.type,p.actionIndex===66?'pass':'move');
      }
      assert.ok(Math.abs(priors.reduce((a,p)=>a+p.prior,0)-1)<1e-6,'prior sum');
      if(record.manifest==='model-free-manifest.json') {
        assert.equal(first.value,undefined,'model-free value must not be invented');
        top=new ModelFreeAI(model).getTopMoves(e,e.currentPlayer,67);
        assert.equal(canonical(serializeEngineState(e)),before,'ModelFreeAI mutated state');
        assert.deepEqual([...top.map(p=>p.actionIndex)].sort((a,b)=>a-b),s.legal,'ModelFreeAI roots');
      } else {
        assert.ok(Number.isFinite(first.value)&&Math.abs(first.value)<=1,'value finite/range');
        assert.equal(first.pointScores.length, 66);
        assert.ok([...first.pointScores, first.passScore].every(Number.isFinite));
      }
    } catch (error) {
      errors.push(String(error.stack || error));
    }
    let status = 'PASS';
    if (errors.length) status = 'FAIL';
    else if (record.manifest !== 'model-free-manifest.json' && !spec.action_contract?.pass && s.legal.length > 1) {
      status = 'EXPECTED_LEGACY_LIMITATION';
    }
    const sample = {
      model: record.id, kind: record.kind, weight_sha256: hash(raw), state: s.name,
      prefix: s.prefix, extraPass: !!s.extraPass, status, errors, first, second, top,
    };
    results.push(sample);
    await writeFile(resolve(out,`${record.id}--${s.name}.json`),canonical(sample)+'\n');
  }
}
let status = 'PASS';
if (results.some(result => result.status === 'FAIL')) status = 'FAIL';
else if (results.some(result => result.status === 'EXPECTED_LEGACY_LIMITATION')) {
  status = 'PASS_WITH_LEGACY_LIMITATION';
}
const compact = {
  schema: 'lifeline-neural-compatibility-v1',
  status,
  checked_at: new Date().toISOString(),
  elapsed_ms: performance.now() - started,
  scope: 'g11 triangle / territory-v3 / classic; compatibility trial, not playing strength or training parity',
  command: 'node web/tools/probe-existing-ai-models-20261117.mjs',
  runtime: process.version,
  source_sha256: {
    routes: hash(routesBytes),
    checkpoint: hash(checkpointBytes),
    script: hash(await readFile(new URL(import.meta.url))),
    research_ai: hash(await readFile(resolve(root, 'web/web前端/ResearchAI.js'))),
    model_free_ai: hash(await readFile(resolve(root, 'web/web前端/ModelFreeAI.js'))),
  },
  state_samples: states.map(({ name, prefix, state, legal, extraPass }) => ({
    name, prefix, extraPass: !!extraPass, actor: state.currentPlayer,
    history_count: state.historyHashes.length, consecutive_skips: state.consecutiveSkips,
    legal_count: legal.length, state_sha256: digest(state),
  })),
  total: results.length,
  passed: results.filter(result => result.status === 'PASS').length,
  failed: results.filter(result => result.status === 'FAIL').length,
  legacy_limitations: results.filter(result => result.status === 'EXPECTED_LEGACY_LIMITATION').length,
  models: records.map(record => ({
    id: record.id, kind: record.kind, weight_sha256: record.expected_sha256,
    trained_board_sizes: record.trained_board_sizes,
    cases: results.filter(result => result.model === record.id).map(result => ({
      state: result.state, status: result.status,
      error: result.errors.map(error => error.split('\n')[0]),
    })),
  })),
};
await writeFile(resolve(doc,'NEURAL-COMPATIBILITY-v2.json'),JSON.stringify(compact,null,2)+'\n');
await writeFile(resolve(doc,'NEURAL-COMPATIBILITY-v2.md'),`# 神经模型兼容性试验\n\n状态：**${compact.status}**。${compact.passed}/${compact.total} 样本通过；${compact.failed} 失败。范围：${compact.scope}。\n\n命令：\`${compact.command}\`。用首个真实 pilot 的动作逐步原生回放并校验前后状态摘要，重复前向；PASS 的动作索引为 66。原 pilot 最后一步 PASS 已终局，因此另从真实前缀分叉并原生执行一次合法 PASS。检查所有合法根、坐标、有限且归一的先验、研究网络 value、来源状态不变和权重哈希。model-free 没有 value。样本结果及模型身份见 [JSON](NEURAL-COMPATIBILITY-v2.json)，原始状态及输出保留在本地临时目录。\n\nlegacy 三个模型按原清单在有合法落点时不提供 PASS，记录为 EXPECTED_LEGACY_LIMITATION；模型观察未显式包含完整逻辑边与 Superko 历史，历史用于合法掩码。model-free 源训练编码器 dqn.py 使用动态 PASS 索引 game.num_points，g11 为 66；这不单独证明历史 checkpoint 训练来源。Python/Web 数值 parity 本次未执行；同模型重复只检查确定性，不是跨实现正确性证明。原始研究模型及 v2 模型在 v3 均为兼容试验；g11 不在 legacy 模型训练尺寸中。\n\n失败明细：\n${compact.models.filter(m=>m.cases.some(c=>c.status==='FAIL')).map(m=>`- ${m.id}: ${m.cases.filter(c=>c.status==='FAIL').map(c=>`${c.state} (${c.error.join('; ')})`).join(', ')}`).join('\n')||'- 无'}\n`);
console.log(JSON.stringify({status:compact.status,passed:compact.passed,failed:compact.failed,elapsed_ms:compact.elapsed_ms}));
process.exitCode=compact.failed?1:0;
