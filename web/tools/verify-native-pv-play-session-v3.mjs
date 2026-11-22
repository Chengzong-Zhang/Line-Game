// Derived from verify-native-pv-play-session-v2.mjs SHA-256 ef84d67726e3d9e247c9f5bca9e1a972db1218eff4a55970b4f61ec79d3eadba.
// Semantic change: require v3 session format; search schema and budget remain v1-compatible. No old record is relabeled.
import { createHash } from 'node:crypto';
import { open, readFile } from 'node:fs/promises';
import { basename, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const same = isDeepStrictEqual, hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);

export function verifyNativePvPlaySessionV3(envelope, expectedCandidateSha256) {
  check(hex(expectedCandidateSha256) && envelope?.body && hex(envelope.integrity)
    && envelope.integrity === digest(envelope.body), 'Invalid session envelope/integrity');
  const body = envelope.body, settings = body.settings;
  check(body.format === 'lifeline-native-pv-play-session-v3' && body.candidateSha256 === expectedCandidateSha256
    && hex(body.candidateIdentity) && ['BLACK','WHITE'].includes(body.humanSeat)
    && Array.isArray(body.actions) && body.actions.length <= 2000
    && settings?.gridSize === 11 && settings.playerCount === 2 && settings.boardShape === 'triangle'
    && settings.rulesVersion === 'territory-v3' && settings.rootMode === 'classic'
    && settings.rootRulesVersion === 'root-v1' && settings.protectionRule === 'duel-first-unprotected-v1'
    && settings.startPlayer === 'BLACK', 'Unexpected session scope or candidate');
  const engine = new GameEngine({ ...settings, deferTerritoryUpdates: true }); engine._isReplayingBatch = true;
  const counts = { actions:0, human:0, ai:0, passes:0, visits:0, network_leaves:0, terminal_leaves:0, proven_leaves:0, sources:{} };
  for (const [step, row] of body.actions.entries()) {
    check(row && !engine.gameOver && row.actor === engine.currentPlayer && ['move','skip'].includes(row.type)
      && (row.type === 'skip' ? row.point === null : Array.isArray(row.point) && row.point.length === 2
        && row.point.every(Number.isInteger)), `Invalid actor/action at ${step}`);
    const state = serializeEngineState(engine), stateHash = digest(state), legal = engine.getLegalMoves();
    const mask = Array(engine.validPositions.length + 1).fill(false);
    for (const move of legal) {
      const index = engine._keyToIdx.get(move.point.join(','));
      check(Number.isInteger(index) && !mask[index], 'Invalid native legal move'); mask[index] = true;
    }
    mask[engine.validPositions.length] = true;
    check(digest(serializeEngineState(engine)) === stateHash, 'Legal enumeration changed rule state');
    const selectedIndex = row.type === 'skip' ? engine.validPositions.length : engine._keyToIdx.get(row.point.join(','));
    check(Number.isInteger(selectedIndex) && mask[selectedIndex], `Illegal action at ${step}`);
    let immediate = false;
    if (row.actor === body.humanSeat) {
      check(!row.ai, 'Human action unexpectedly has AI evidence'); counts.human++;
    } else {
      const ai = row.ai, s = ai?.searchStats, budget = s?.budget;
      check(ai && ai.candidateSha256 === expectedCandidateSha256 && typeof ai.requestId === 'string'
        && ai.source === ai.decisionSource && ai.source === s?.decision_source
        && s.schema === 'lifeline-native-policy-value-search-v1' && s.root_state_sha256 === stateHash
        && s.root_player === row.actor && s.runtime_admitted === false && s.test_only === false
        && s.policy_mask === false && s.policy_target === null && same(s.legal_mask,mask)
        && s.selected_index === selectedIndex
        && same(s.selected_action, { type:row.type === 'skip' ? 'pass' : 'move', point:row.point })
        && Array.isArray(s.roots) && s.roots.length === mask.filter(Boolean).length && budget,
      `Invalid AI identity/action at ${step}`);
      const legalIndices = mask.flatMap((valid,index) => valid ? [index] : []);
      let visits = 0, network = 0, terminal = 0, proven = 0;
      for (const [i, root] of s.roots.entries()) {
        const index = legalIndices[i], action = index === engine.validPositions.length
          ? { type:'pass', point:null } : { type:'move', point:engine.validPositions[index] };
        check(root.index === index && same(root.action, action) && Number.isInteger(root.visits) && root.visits >= 0
          && Number.isInteger(root.network_leaves) && root.network_leaves >= 0
          && Number.isInteger(root.terminal_leaves) && root.terminal_leaves >= 0
          && Number.isInteger(root.proven_leaves) && root.proven_leaves >= 0
          && root.network_leaves + root.terminal_leaves + root.proven_leaves === root.visits
          && Number.isFinite(root.valueSum) && Math.abs(root.valueSum) <= root.visits + 1e-9
          && (root.prior === null || Number.isFinite(root.prior) && root.prior >= 0 && root.prior <= 1),
        `Invalid AI root accounting at ${step}`);
        visits += root.visits; network += root.network_leaves; terminal += root.terminal_leaves; proven += root.proven_leaves;
      }
      check(Number.isInteger(budget.simulations) && budget.simulations === visits
        && Number.isInteger(budget.maxSimulations) && visits <= budget.maxSimulations
        && Number.isFinite(budget.elapsedMs) && budget.elapsedMs >= 0, 'AI visit totals mismatch');
      check(budget.maxSimulations === 1024 && budget.maxNodes === 2048 && budget.maxDepth === 16
        && budget.cPuct === 1.4 && budget.priorMix === 0.05 && budget.forceRootCoverage === true
        && budget.proveLeafPassWins === true && Number.isFinite(budget.timeMs) && budget.timeMs > 0
        && budget.timeMs <= 7500 && budget.proofTimeMs === Math.min(75, budget.timeMs)
        && Number.isFinite(ai.returnedMs) && ai.returnedMs >= 0 && Number.isFinite(ai.acceptedMs)
        && ai.acceptedMs >= ai.returnedMs && ai.acceptedMs < 10000, 'Unexpected v3 budget or late action');
      if (s.decision_source === 'PUCT_APPROX_VISITS') {
        check(visits > 0 && s.roots.reduce((best,r) => r.visits > best.visits ? r : best).index === selectedIndex,
          'PUCT selection mismatch');
      } else if (s.decision_source === 'PRIORS_FALLBACK') {
        check(visits === 0 && s.roots.every(r => r.prior !== null)
          && s.roots.reduce((best,r) => r.prior > best.prior ? r : best).index === selectedIndex, 'Prior fallback mismatch');
      } else if (s.decision_source === 'LEGAL_FALLBACK') {
        check(visits === 0 && s.roots.every(r => r.prior === null) && selectedIndex === legalIndices[0], 'Legal fallback mismatch');
      } else if (s.decision_source === 'IMMEDIATE_NATURAL_WIN') {
        check(visits === 0 && s.proof?.kind === 'IMMEDIATE_NATURAL_WIN' && s.proof.winning_index === selectedIndex,
          'Immediate proof metadata mismatch'); immediate = true;
      } else throw new Error('Unknown AI decision source');
      counts.ai++; counts.visits += visits; counts.network_leaves += network;
      counts.terminal_leaves += terminal; counts.proven_leaves += proven;
      counts.sources[s.decision_source] = (counts.sources[s.decision_source] ?? 0) + 1;
    }
    const result = row.type === 'skip' ? engine.skipTurn() : engine.playMove(row.point);
    check(result?.success, `Native action rejected at ${step}`);
    if (immediate) check(engine.gameOver && engine.getWinner() === row.actor,
      'Claimed immediate victory is not a native terminal win');
    counts.actions++; if (row.type === 'skip') counts.passes++;
  }
  check(same(serializeEngineState(engine), body.finalState), 'Final complete rule state/history mismatch');
  let outcome = null;
  if (engine.gameOver) {
    GameEngine.prototype._updateTerritories.call(engine);
    const area = Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area]));
    const high = Math.max(...Object.values(area)), leaders = engine.activePlayers.filter(player => area[player] === high);
    const winner = leaders.length === 1 ? leaders[0] : 'DRAW';
    check(engine.getWinner() === winner, 'Native final score mismatch');
    outcome = { area, leaders, winner };
  }
  return { human_seat: body.humanSeat, final_state_sha256: digest(serializeEngineState(engine)),
    terminal: engine.gameOver, outcome, ...counts };
}
async function main(args) {
  const sessions = [], values = {};
  for (let i=0;i<args.length;i++) {
    const flag=args[i], value=args[++i];
    check(value && ['--session','--candidate-sha256','--report'].includes(flag), 'Invalid CLI options');
    if(flag==='--session') sessions.push(value);
    else { check(!Object.hasOwn(values,flag), 'Duplicate CLI option'); values[flag]=value; }
  }
  check(sessions.length > 0 && sessions.every(isAbsolute) && isAbsolute(values['--report'] ?? '')
    && hex(values['--candidate-sha256']), 'Use --session ABS (repeatable), --candidate-sha256 HEX, --report ABS');
  const rows=[];
  for(const path of sessions) {
    const raw=await readFile(path), parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    rows.push({ file:basename(path), sha256:sha(raw), ...verifyNativePvPlaySessionV3(parsed,values['--candidate-sha256']) });
  }
  const report={ schema:'native-c-browser-session-replay-v3', status:'PASS_SAME_NATIVE_ENGINE_REPLAY',
    candidate_sha256:values['--candidate-sha256'], sessions:rows,
    totals:{sessions:rows.length,actions:rows.reduce((n,r)=>n+r.actions,0),ai:rows.reduce((n,r)=>n+r.ai,0),
      human:rows.reduce((n,r)=>n+r.human,0),passes:rows.reduce((n,r)=>n+r.passes,0),
      terminal:rows.filter(r=>r.terminal).length},
    limitations:['Replay checks serialized state and recorded search accounting with the same native engine; it does not rerun search or inference.',
      'The candidate hash is matched against export metadata; this does not prove the model bytes or browser source identity.',
      'These session exports are overlapping UI fixtures, not independent games or strength evidence.'] };
  const raw=Buffer.from(JSON.stringify(report,null,2)+'\n'),file=await open(resolve(values['--report']),'wx');
  try{await file.writeFile(raw);await file.sync();}finally{await file.close();}
  console.log(JSON.stringify({status:report.status,report:resolve(values['--report']),sha256:sha(raw),totals:report.totals}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
