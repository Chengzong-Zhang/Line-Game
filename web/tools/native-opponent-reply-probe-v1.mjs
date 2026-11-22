// Offline, bounded two-position comparison. Preparation never loads a model.
import { readFile, writeFile, mkdir, link, unlink } from 'node:fs/promises';
import { resolve, dirname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { Worker } from 'node:worker_threads';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SCREEN = resolve(ROOT, 'working/tmp/high-level-ai-20261117/native-pv-followup-10h-1795097873219/screen');
const WORKER = resolve(ROOT, 'web/tools/native-opponent-reply-probe-worker-v1.mjs');
const SELF = fileURLToPath(import.meta.url);
const OLD_DEADLINE = 1795133873219;
const sha = x => createHash('sha256').update(x).digest('hex');
const digest = x => sha(JSON.stringify(x));
const check = (ok, message) => { if (!ok) throw Error(message); };
const jsonBytes = x => Buffer.from(JSON.stringify(x) + '\n');
const load = async p => JSON.parse(await readFile(p, 'utf8'));
const noEscape = p => { const rel = relative(resolve(ROOT, 'working/tmp'), resolve(p));
  check(rel && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel), 'Run root must be inside working/tmp'); };
const inRepo = p => { const rel = relative(ROOT, p); return rel && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel); };
async function writeNew(p, body) { await writeFile(p, jsonBytes(body), { flag: 'wx' }); }
// Traverse relative ES imports; node builtins are provided by the pinned node executable.
async function sources(entries) {
  const queue = entries.map(x => resolve(x)), seen = new Map();
  while (queue.length) {
    const path = queue.pop(); if (seen.has(path)) continue;
    check(inRepo(path), 'Source outside repository');
    const raw = await readFile(path); seen.set(path, sha(raw));
    const text = raw.toString('utf8');
    for (const m of text.matchAll(/\b(?:from\s*|import\s*\()\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const spec = m[1].split('?')[0], child = resolve(dirname(path), spec);
      if (/\.(?:mjs|js)$/.test(child)) queue.push(child);
    }
  }
  return Object.fromEntries([...seen].sort(([a], [b]) => a.localeCompare(b)));
}
function replayStep(e, a) {
  check(!e.gameOver && e.currentPlayer === a.actor && digest(serializeEngineState(e)) === a.before, 'Replay before/actor mismatch');
  const r = a.type === 'move' ? e.playMove(a.point) : a.type === 'pass' ? e.skipTurn() : null;
  check(r?.success && digest(serializeEngineState(e)) === a.after, 'Replay after/action mismatch');
}
export async function prepare(runRoot) {
  noEscape(runRoot);
  const cpBytes = await readFile(resolve(SCREEN, 'checkpoint.json'));
  const configBytes = await readFile(resolve(SCREEN, 'config.json'));
  const checkpoint = JSON.parse(cpBytes), config = JSON.parse(configBytes), model = config.profiles[0];
  check(sha(cpBytes) === '3a850ea61850950b12b1bd250e076ca64897eca2c7cedeae81da0384616a94b7'
    && sha(configBytes) === 'a31a883c0317448b57a006a1bfda29d51943d54c80bd22a258c0830a0e7bff41', 'Frozen screen changed');
  check(model.candidateSha256 === 'b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637'
    && sha(await readFile(model.candidatePath)) === model.candidateSha256, 'Pinned model changed');
  const ids = ['opening-transfer-1-black-1-white-0', 'opening-transfer-1-black-2-white-0'];
  const inputs = [];
  for (const id of ids) {
    const game = checkpoint.games.find(x => x.id === id); check(game, 'Missing selected game');
    const e = new GameEngine(config.settings); e._isReplayingBatch = true;
    for (const a of game.opening.steps) replayStep(e, a);
    check(digest(serializeEngineState(e)) === game.opening.stateHash
      && JSON.stringify(serializeEngineState(e)) === JSON.stringify(game.opening.state), 'Opening state mismatch');
    // Four opening actions + 21 post-opening actions precede action 26.
    for (const a of game.actions.slice(0, 21)) replayStep(e, a);
    const actual = game.actions[21], response = game.actions[22], state = serializeEngineState(e);
    check(actual?.profileIndex === 0 && actual.actor === e.currentPlayer && actual.before === digest(state)
      && actual.type === 'move' && response?.type === 'move', 'Unexpected recorded witness');
    const actualRootIndex = e._keyToIdx.get(actual.point.join(','));
    replayStep(e, actual); check(response.actor === e.currentPlayer && response.before === digest(serializeEngineState(e)), 'Reply actor/state mismatch');
    const actualReplyIndex = e._keyToIdx.get(response.point.join(',')); replayStep(e, response);
    check(Number.isInteger(actualRootIndex) && Number.isInteger(actualReplyIndex), 'Invalid witness action');
    inputs.push({ schema: 'lifeline-opponent-reply-probe-input-v1', id, ply: 26, actor: state.currentPlayer,
      state, state_sha256: digest(state), actual_action: { type: actual.type, point: actual.point },
      actual_root_index: actualRootIndex, actual_response: { actor: response.actor, type: response.type, point: response.point },
      actual_reply_index: actualReplyIndex, actual_response_before: response.before, actual_response_after: response.after });
  }
  const sourceHashes = await sources([SELF, WORKER, resolve(ROOT, 'web/package.json'), resolve(ROOT, 'web/tools/native-policy-value-search-v2.mjs'),
    resolve(ROOT, 'web/tools/native-policy-value-trained-inference-v2.mjs'),
    resolve(ROOT, 'web/tools/native-policy-value-search-evaluator-v1.mjs'),
    resolve(ROOT, 'web/tools/defensive-training-data-v1.mjs'),
    resolve(ROOT, 'web/tools/python-candidate-envelope-v1.mjs')]);
  const identity = JSON.parse(await readFile(model.candidatePath, 'utf8')).body.identity;
  // Exclusive mkdir plus exclusive files: re-preparing never overwrites prior evidence.
  await mkdir(runRoot);
  const inputRows = [];
  for (let i = 0; i < inputs.length; i++) {
    const name = `input-${i + 1}.json`, raw = jsonBytes(inputs[i]);
    await writeFile(resolve(runRoot, name), raw, { flag: 'wx' });
    inputRows.push({ name, sha256: sha(raw), state_sha256: inputs[i].state_sha256, id: inputs[i].id });
  }
  const plan = { schema: 'lifeline-opponent-reply-probe-plan-v1', run_root: resolve(runRoot),
    inputs: inputRows, model: { path: model.candidatePath, sha256: model.candidateSha256, identity },
    frozen_screen: { checkpoint_path: resolve(SCREEN, 'checkpoint.json'), checkpoint_sha256: sha(cpBytes),
      config_path: resolve(SCREEN, 'config.json'), config_sha256: sha(configBytes) },
    sources: sourceHashes, node: { path: process.execPath, sha256: sha(await readFile(process.execPath)), exec_argv: process.execArgv,
      node_options: process.env.NODE_OPTIONS ?? null, node_path: process.env.NODE_PATH ?? null },
    search: { searchTimeMs: model.searchTimeMs, maxSimulations: model.maxSimulations, maxNodes: model.maxNodes,
      maxDepth: model.maxDepth, proofTimeMs: model.proofTimeMs, cPuct: model.cPuct, priorMix: model.priorMix },
    hard_request_ms: 10000, units: inputRows.flatMap((x, i) => [false, true].map(enabled => ({
      id: `${i + 1}-${enabled ? 'on' : 'off'}`, input: x.name, enabled }))),
    limitations: 'Two selected development positions; no model evaluation has yet run. No strength or admission claim.' };
  const planBytes = jsonBytes(plan); await writeFile(resolve(runRoot, 'plan.json'), planBytes, { flag: 'wx' });
  await writeNew(resolve(runRoot, 'prepare-receipt.json'), { schema: 'lifeline-opponent-reply-probe-prepare-receipt-v1',
    plan_sha256: sha(planBytes), positions: inputs.map(x => ({ id: x.id, state_sha256: x.state_sha256,
      actual_action: x.actual_action, actual_response: x.actual_response })), model_sha256: model.candidateSha256,
    source_count: Object.keys(sourceHashes).length, inference_executed: false,
    next_check_command: `node web/tools/native-opponent-reply-probe-v1.mjs --check --run-root "${resolve(runRoot)}" --plan-sha256 ${sha(planBytes)}`,
    pending_run_command: `node web/tools/native-opponent-reply-probe-v1.mjs --run --run-root "${resolve(runRoot)}" --plan-sha256 ${sha(planBytes)} --authorization "<new-authorization-file>" --authorization-sha256 <new-authorization-file-sha256>`,
    required_authorization: { schema: 'lifeline-opponent-reply-probe-authorization-v1', plan_sha256: sha(planBytes),
      start_epoch_ms: '<new-authorized-start>', end_epoch_ms: '<new-authorized-end>' },
    note: 'Placeholders are not an authorization. New explicit user authorization is required before creating a valid window.' });
  return { run_root: resolve(runRoot), plan_sha256: sha(planBytes), positions: inputs.length, inference_executed: false };
}
export async function verifyPlan(runRoot, expected) {
  noEscape(runRoot); const raw = await readFile(resolve(runRoot, 'plan.json')), planHash = sha(raw);
  check(planHash === expected, 'Plan hash mismatch'); const plan = JSON.parse(raw);
  check(plan.schema === 'lifeline-opponent-reply-probe-plan-v1' && plan.run_root === resolve(runRoot)
    && plan.inputs.length === 2 && plan.units.length === 4 && plan.hard_request_ms === 10000
    && JSON.stringify(plan.units) === JSON.stringify([
      { id:'1-off', input:'input-1.json', enabled:false }, { id:'1-on', input:'input-1.json', enabled:true },
      { id:'2-off', input:'input-2.json', enabled:false }, { id:'2-on', input:'input-2.json', enabled:true }])
    && plan.model.sha256 === 'b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637'
    && plan.frozen_screen.checkpoint_sha256 === '3a850ea61850950b12b1bd250e076ca64897eca2c7cedeae81da0384616a94b7'
    && plan.frozen_screen.config_sha256 === 'a31a883c0317448b57a006a1bfda29d51943d54c80bd22a258c0830a0e7bff41'
    && JSON.stringify(plan.search) === JSON.stringify({ searchTimeMs:7500, maxSimulations:1024, maxNodes:2048,
      maxDepth:16, proofTimeMs:75, cPuct:1.4, priorMix:0.05 }), 'Invalid plan');
  for (const [p, h] of Object.entries(plan.sources)) check(inRepo(p) && sha(await readFile(p)) === h, `Source drift: ${p}`);
  check(process.execPath === plan.node.path && sha(await readFile(process.execPath)) === plan.node.sha256
    && JSON.stringify(process.execArgv) === JSON.stringify(plan.node.exec_argv)
    && (process.env.NODE_OPTIONS ?? null) === plan.node.node_options
    && (process.env.NODE_PATH ?? null) === plan.node.node_path, 'Node drift');
  for (const x of plan.inputs) {
    check(/^(input-[12]\.json)$/.test(x.name), 'Invalid input name');
    const b = await readFile(resolve(runRoot, x.name)); check(sha(b) === x.sha256, 'Input hash mismatch');
    const input = JSON.parse(b); check(input.id === x.id && input.state_sha256 === x.state_sha256
      && digest(input.state) === input.state_sha256, 'Input state mismatch');
  }
  check(sha(await readFile(plan.frozen_screen.checkpoint_path)) === plan.frozen_screen.checkpoint_sha256
    && sha(await readFile(plan.frozen_screen.config_path)) === plan.frozen_screen.config_sha256, 'Screen source drift');
  check(sha(await readFile(plan.model.path)) === plan.model.sha256, 'Model source drift');
  for (const unit of plan.units) {
    let receipt;
    try { receipt = unseal(await load(resolve(runRoot, 'results', `${unit.id}.json`))); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (!receipt) continue;
    check(receipt.schema === 'lifeline-opponent-reply-probe-receipt-v1' && receipt.plan_sha256 === planHash
      && receipt.unit_id === unit.id && /^[a-f0-9]{64}$/.test(receipt.authorization_sha256 ?? '')
      && ['COMPLETE','TIMEOUT','ERROR'].includes(receipt.status)
      && Number.isFinite(receipt.total_ms) && receipt.total_ms >= 0, 'Result receipt mismatch');
    if (receipt.status === 'COMPLETE') {
      const x = receipt.detail, input = plan.inputs.find(i => i.name === unit.input);
      check(x?.schema === 'lifeline-opponent-reply-probe-worker-result-v1' && x.unit_id === unit.id
        && x.state_sha256 === input.state_sha256 && x.model_sha256 === plan.model.sha256
        && x.enabled === unit.enabled, 'Saved worker result identity mismatch');
    }
  }
  return { plan, planHash };
}
export function validateAuthorization(a, planHash, now = Date.now()) {
  check(a && a.schema === 'lifeline-opponent-reply-probe-authorization-v1'
    && a.plan_sha256 === planHash && Number.isSafeInteger(a.start_epoch_ms) && Number.isSafeInteger(a.end_epoch_ms)
    && a.start_epoch_ms > OLD_DEADLINE && a.end_epoch_ms > a.start_epoch_ms
    && a.end_epoch_ms - a.start_epoch_ms <= 300000 && now >= a.start_epoch_ms
    && now + 10000 <= a.end_epoch_ms, 'Missing, expired, out-of-window, or invalid new authorization');
}
export async function runWorkerBounded(workerUrl, data, timeoutMs) {
  const started = performance.now(), worker = new Worker(workerUrl, { workerData: data });
  let timer;
  try {
    return await new Promise(resolveResult => {
      let settled = false;
      const done = (status, detail) => { if (settled) return; settled = true; clearTimeout(timer);
        resolveResult({ status, detail, total_ms: performance.now() - started }); };
      timer = setTimeout(() => done('TIMEOUT', null), timeoutMs);
      worker.once('message', x => done('COMPLETE', x));
      worker.once('error', e => done('ERROR', String(e?.message ?? e)));
      worker.once('exit', code => done('ERROR', `worker exited before result: ${code}`));
    });
  } finally { clearTimeout(timer); await worker.terminate(); }
}
const seal = body => ({ body, integrity: digest(body) });
function unseal(x) { check(x?.body && x.integrity === digest(x.body), 'Result receipt corruption'); return x.body; }
async function atomicNew(path, body) {
  const tmp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tmp, jsonBytes(body), { flag: 'wx' });
  await link(tmp, path); await unlink(tmp); // hard-link commit refuses overwrite
}
// Shared persistence logic permits a synthetic worker in the test only; CLI fixes execute to the real worker.
export async function runUnits(runRoot, plan, planHash, authorize, execute, authorizationHash = null) {
  const resultsDir = resolve(runRoot, 'results'); await mkdir(resultsDir, { recursive: true });
  let count = 0;
  for (const unit of plan.units) {
    const resultPath = resolve(resultsDir, `${unit.id}.json`);
    let saved;
    try { saved = unseal(await load(resultPath)); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (saved) {
      check(saved.plan_sha256 === planHash && saved.unit_id === unit.id
        && ['COMPLETE','TIMEOUT','ERROR'].includes(saved.status), 'Result identity mismatch');
      if (saved.status === 'ERROR') return count;
      continue;
    }
    await authorize();
    const outcome = await execute(unit);
    check(['COMPLETE','TIMEOUT','ERROR'].includes(outcome.status), 'Invalid outcome');
    await atomicNew(resultPath, seal({ schema: 'lifeline-opponent-reply-probe-receipt-v1',
      plan_sha256: planHash, authorization_sha256: authorizationHash, unit_id: unit.id, ...outcome })); count++;
    if (outcome.status === 'ERROR') break;
  }
  return count;
}
async function lease(runRoot) {
  const server = createServer(s => s.destroy()), port = 15000 + parseInt(sha(runRoot.toLowerCase()).slice(0,8),16) % 5000;
  await new Promise((yes,no) => { server.once('error', no); server.listen({ host:'127.0.0.1', port, exclusive:true }, yes); });
  return server;
}
async function main(args) {
  const get = flag => { const i = args.indexOf(flag); return i < 0 ? null : args[i + 1]; };
  const mode = args[0], runRoot = resolve(get('--run-root') ?? '');
  check(get('--run-root') && ['--prepare-inputs','--check','--run'].includes(mode), 'Invalid command');
  if (mode === '--prepare-inputs') { console.log(JSON.stringify(await prepare(runRoot))); return; }
  const expected = get('--plan-sha256'); check(/^[a-f0-9]{64}$/.test(expected ?? ''), 'Explicit plan hash required');
  if (mode === '--run') {
    const path = get('--authorization'), expectedAuth = get('--authorization-sha256');
    check(path && /^[a-f0-9]{64}$/.test(expectedAuth ?? ''), 'Explicit new authorization file and hash required');
    const raw = await readFile(resolve(path)); check(sha(raw) === expectedAuth, 'Authorization hash mismatch');
    const auth = JSON.parse(raw); validateAuthorization(auth, expected); // before model imports or Worker creation
    const { plan, planHash } = await verifyPlan(runRoot, expected);
    const guard = await lease(runRoot);
    try {
      const count = await runUnits(runRoot, plan, planHash, async () => {
        const latest = await readFile(resolve(path)); check(sha(latest) === expectedAuth, 'Authorization drift');
        validateAuthorization(JSON.parse(latest), planHash);
        await verifyPlan(runRoot, expected);
        validateAuthorization(auth, planHash);
      }, async unit => {
        const input = await load(resolve(runRoot, unit.input));
        validateAuthorization(auth, planHash);
        const outcome = await runWorkerBounded(WORKER, { authorization: auth, unit, input, plan, planHash },
          Math.min(plan.hard_request_ms, auth.end_epoch_ms - Date.now()));
        if (outcome.status === 'COMPLETE') {
          const x = outcome.detail;
          check(x?.schema === 'lifeline-opponent-reply-probe-worker-result-v1' && x.unit_id === unit.id
            && x.state_sha256 === input.state_sha256 && x.model_sha256 === plan.model.sha256
            && x.enabled === unit.enabled, 'Worker result identity mismatch');
        }
        return outcome;
      }, expectedAuth);
      console.log(JSON.stringify({ status: 'FINISHED_OR_WINDOW_LIMITED', new_units: count, plan_sha256: planHash }));
    } finally { await new Promise(r => guard.close(r)); }
  } else {
    const { planHash } = await verifyPlan(runRoot, expected);
    console.log(JSON.stringify({ status: 'CHECK_OK_NO_INFERENCE', plan_sha256: planHash }));
  }
}
if (process.argv[1] && resolve(process.argv[1]) === SELF) main(process.argv.slice(2)).catch(e => { console.error(e.stack); process.exitCode = 1; });
