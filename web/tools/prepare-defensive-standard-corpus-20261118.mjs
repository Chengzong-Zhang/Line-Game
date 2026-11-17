// Offline native replay and unlabelled input preparation only; no search or job launch.
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { engineFromTrainingState } from './defensive-training-data-v1.mjs';
import { sourceClosure } from './prepare-product-teacher-pilot-20261118.mjs';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const base = resolve(root, 'working/tmp/high-level-ai-20261117');
const checkpointPath = resolve(base, 'arena/screening-v2-duel-M1UPbq/checkpoint.json');
const replayPath = resolve(base, 'arena/screening-v2-duel-M1UPbq/native-replay-verification.json');
const design = resolve(root, 'working/docs/verification/high-level-ai-20261117/STANDARD-CORPUS-DESIGN-20261118.md');
const checkpointHash = '4515c01a39662ff84378fba1df526bd5d7ac51e2c4e66c792815a1275cce9e2e';
const replayHash = 'eab8ec89f2ab40a078230cd5061046fdeccb2ef666afc144bcdbec16d880154e';
const settings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', protectionRule: 'duel-first-unprotected-v1', deferTerritoryUpdates: true };
export const VALIDATION_GROUPS = Object.freeze(['a-4', 'b-4']);
const sha = x => createHash('sha256').update(x).digest('hex');
const digest = x => sha(JSON.stringify(x));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const within = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
const bytes = x => Buffer.from(`${JSON.stringify(x)}\n`, 'utf8');
const phase = n => n <= 5 ? 'early' : n <= 11 ? 'middle' : 'late';
const order = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

function groupOf(entry) {
  const m = /^opening-([ab])-black-([0-5])-white-([0-5])$/.exec(entry.id);
  check(m && entry.opening?.id === m[1] && ((m[2] === '5') !== (m[3] === '5')), 'Invalid group ID/opening');
  return { group: `${m[1]}-${m[2] === '5' ? m[3] : m[2]}`, opening: m[1], black: +m[2], white: +m[3] };
}
function scope(engine) {
  check(engine.gridSize === 11 && engine.validPositions.length === 66 && engine.playerCount === 2
    && engine.boardShape === 'triangle' && engine.rulesVersion === 'territory-v3' && engine.rootMode === 'classic'
    && engine.protectionRule === 'duel-first-unprotected-v1' && !engine.gameOver, 'Wrong or terminal state');
}
function apply(engine, action) {
  check(!engine.gameOver && action?.actor === engine.currentPlayer && digest(serializeEngineState(engine)) === action.before,
    'Replay before/actor mismatch');
  check((action.type === 'move' && Array.isArray(action.point) && action.point.length === 2 && action.point.every(Number.isInteger))
    || (action.type === 'pass' && action.point === null), 'Invalid recorded action');
  const result = action.type === 'move' ? engine.playMove(action.point) : engine.skipTurn();
  check(result?.success && digest(serializeEngineState(engine)) === action.after, 'Replay after/legality mismatch');
}
export function extractStandard(checkpoint) {
  check(Array.isArray(checkpoint?.games) && checkpoint.games.length === 20 && checkpoint.units === 440
    && new Set(checkpoint.games.map(g => g.id)).size === 20, 'Unexpected source scope');
  const groups = new Map(), all = [], gameTable = [];
  for (const entry of [...checkpoint.games].sort(order)) {
    const info = groupOf(entry), split = VALIDATION_GROUPS.includes(info.group) ? 'validation' : 'train';
    groups.set(info.group, [...(groups.get(info.group) ?? []), info]);
    check(Array.isArray(entry.opening.steps) && entry.opening.steps.length === 2 && Array.isArray(entry.actions)
      && entry.actions.length > 0 && entry.result?.status === 'terminal', 'Missing opening/actions/natural terminal');
    const engine = new GameEngine(settings); engine._isReplayingBatch = true;
    function capture(n) {
      scope(engine);
      const state = serializeEngineState(engine), rawHash = digest(state), canonHash = digest(canonical(state));
      const restored = engineFromTrainingState(state);
      check(same(serializeEngineState(restored), state), 'Full state restoration mismatch');
      const legal = restored.getLegalMoves().length, rootActions = restored.getLegalRootActions().length;
      check(same(serializeEngineState(restored), state), 'Legality query changed state');
      const id = `${entry.id}-p${n < 0 ? `opening${n + 2}` : n}`;
      all.push({ id, split, state, meta: { id, game: entry.id, group: info.group, opening: info.opening, split,
        prefix_actions: n, phase: phase(n), actor: state.currentPlayer, state_sha256: rawHash,
        canonical_state_sha256: canonHash, turn_count: state.turnCount, history_count: state.historyHashes.length,
        logical_edges: Object.fromEntries(state.activePlayers.map(p => [p, state.edges[p].length])),
        roots: Object.fromEntries(state.activePlayers.map(p => [p, state.roots[p].length])),
        legal_moves: legal, legal_root_actions: rootActions, pass_included_in_training_contract: true } });
    }
    for (let i = 0; i < 2; i++) { capture(i - 2); apply(engine, entry.opening.steps[i]); }
    const opening = serializeEngineState(engine);
    check(same(opening, entry.opening.state) && digest(opening) === entry.opening.stateHash, 'Opening state/history mismatch');
    for (let i = 0; i < entry.actions.length; i++) {
      capture(i);
      const action = entry.actions[i];
      check(action.profileIndex === (action.actor === 'BLACK' ? info.black : info.white), 'Actor profile mismatch');
      apply(engine, action);
    }
    check(engine.gameOver, 'Expected natural terminal');
    GameEngine.prototype._updateTerritories.call(engine);
    const area = Object.fromEntries(['BLACK', 'WHITE'].map(p => [p, engine.cachedTerritories[p].area]));
    const leaders = Object.keys(area).filter(p => area[p] === Math.max(...Object.values(area)));
    check(same(entry.result.outcome, { area, leaders }), 'Terminal area mismatch');
    gameTable.push({ id: entry.id, group: info.group, split, opening: info.opening, actions: entry.actions.length,
      opening_state_sha256: entry.opening.stateHash, terminal_state_sha256: digest(serializeEngineState(engine)) });
  }
  check(groups.size === 10 && [...groups].every(([key, pair]) => /^[ab]-[0-4]$/.test(key)
    && pair.length === 2 && pair[0].black === pair[1].white && pair[0].white === pair[1].black), 'Invalid paired groups');
  const byHash = new Map();
  for (const row of all) byHash.set(row.meta.canonical_state_sha256, [...(byHash.get(row.meta.canonical_state_sha256) ?? []), row]);
  const kept = [], excluded = [];
  for (const rows of byHash.values()) {
    rows.sort(order);
    const crossSplit = new Set(rows.map(r => r.split)).size > 1;
    for (const [i, row] of rows.entries()) {
      if (crossSplit || i > 0) excluded.push({ ...row.meta, reason: crossSplit ? 'shared_across_splits_drop_all' : 'duplicate_within_split',
        same_state_ids: rows.map(r => r.id), retained_id: crossSplit ? null : rows[0].id });
      else kept.push(row);
    }
  }
  // Deterministic round-robin across six phase/actor strata, then across four cohorts per split.
  const cohorts = Array.from({ length: 4 }, () => []);
  for (const split of ['train', 'validation']) {
    const bins = ['early', 'middle', 'late'].flatMap(p => ['BLACK', 'WHITE'].map(a =>
      kept.filter(r => r.split === split && r.meta.phase === p && r.meta.actor === a).sort(order)));
    let index = 0;
    while (bins.some(b => b.length)) for (const bin of bins) if (bin.length) {
      const row = bin.shift(); row.meta.cohort = index % 4 + 1; cohorts[index++ % 4].push(row);
    }
  }
  return { cohorts, excluded: excluded.sort(order), games: gameTable, total_prefixes: all.length };
}

async function hashes(paths) {
  const result = {};
  for (const p of [...new Set(paths)].sort()) result[p] = sha(await readFile(p));
  return result;
}
async function evidence() {
  const [raw, replay] = await Promise.all([checkpointPath, replayPath].map(p => readFile(p)));
  check(sha(raw) === checkpointHash && sha(replay) === replayHash, 'Source evidence hash mismatch');
  const { integrity, ...source } = JSON.parse(raw), proof = JSON.parse(replay);
  check(integrity === digest(source) && proof.status === 'PASS' && proof.checkpointHash === checkpointHash
    && proof.plannedGames === 20 && proof.units === 440 && proof.games?.length === 20, 'Invalid source seal/replay receipt');
  for (const rel of ['web/web前端/GameEngine.js', 'web/web前端/AIStateProtocol.js']) {
    const actual = resolve(root, rel), matches = Object.entries(proof.sourceHashes ?? {}).filter(([p]) => norm(p) === norm(actual));
    check(matches.length === 1 && sha(await readFile(actual)) === matches[0][1], `Replay source drift: ${rel}`);
  }
  return source;
}
async function exclusive(path, data) {
  const f = await open(path, 'wx'); try { await f.writeFile(data); await f.sync(); } finally { await f.close(); }
}
async function prepare(requested) {
  check(isAbsolute(requested ?? '') && within(requested, base), 'Use an absolute new run root under working/tmp/high-level-ai-20261117');
  const parent = await realpath(dirname(requested)), realBase = await realpath(base);
  check(norm(parent) === norm(realBase) || within(parent, realBase), 'Run parent resolves outside workspace');
  const source = await evidence(), closure = await sourceClosure();
  const sourceFiles = [...closure.files, self, design], before = await hashes(sourceFiles);
  const result = extractStandard(source), inputs = result.cohorts.map(rows => bytes(rows.map(({ id, split, state }) => ({ id, split, state }))));
  await evidence();
  check(same(before, await hashes(sourceFiles)), 'Sources changed during preparation');
  await mkdir(requested); // Existing output is never overwritten.
  const target = await realpath(requested); check(within(target, realBase), 'Output resolves outside workspace');
  for (let i = 0; i < 4; i++) await exclusive(resolve(target, `cohort-${i + 1}.json`), inputs[i]);
  const distribution = {};
  for (const row of result.cohorts.flat()) {
    const m = row.meta, key = `${m.cohort}/${m.split}/${m.phase}/${m.actor}`;
    distribution[key] = (distribution[key] ?? 0) + 1;
  }
  const receipt = { schema: 'lifeline-standard-corpus-preparation-v1', root, checkpoint_path: checkpointPath,
    checkpoint_sha256: checkpointHash, native_replay_path: replayPath, native_replay_sha256: replayHash,
    source_hashes: before, closure, validation_groups: VALIDATION_GROUPS, games: result.games,
    total_prefixes: result.total_prefixes, excluded: result.excluded, distribution,
    cohorts: result.cohorts.map((rows, i) => ({ file: `cohort-${i + 1}.json`, sha256: sha(inputs[i]),
      count: rows.length, states: rows.map(r => r.meta) })),
    deduplication: 'Recursive object-key sorting; arrays retain order. Cross-split duplicates all excluded; within-split lexicographic first kept.',
    scope: 'Observed development games; unlabelled input only. No blind evaluation, labels, training, job, deadline or promotion.' };
  await exclusive(resolve(target, 'preparation.json'), bytes({ ...receipt, integrity: digest(receipt) }));
  return { status: 'PREPARED_UNLABELLED', run_root: target, total_prefixes: result.total_prefixes,
    excluded: result.excluded.length, cohort_counts: result.cohorts.map(x => x.length), distribution };
}
if (process.argv[1] && resolve(process.argv[1]) === self) {
  check(process.argv.length === 4 && process.argv[2] === '--prepare', 'Usage: node prepare-defensive-standard-corpus-20261118.mjs --prepare ABSOLUTE_NEW_RUN_ROOT');
  console.log(JSON.stringify(await prepare(process.argv[3])));
}
