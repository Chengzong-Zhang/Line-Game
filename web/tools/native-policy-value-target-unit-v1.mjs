import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { fastPolicyCandidates } from '../web前端/MultiplayerSearch.js';
import { extractTerminalTargets } from './terminal-selfplay-targets-v1.mjs';
import { qualifyNativeImmediateWin } from './qualify-native-immediate-win-v1.mjs';
import { qualifyNativeSearchPolicy } from './qualify-native-search-policy-v1.mjs';
import { encodeDefensiveNeuralPosition } from './defensive-neural-encoder-v1.mjs';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function copyBytes(value, label) {
  check(value != null && Object.getPrototypeOf(value) === Uint8Array.prototype, `${label} must be an exact Uint8Array`);
  const prototype = Object.getPrototypeOf(Uint8Array.prototype);
  const buffer = Object.getOwnPropertyDescriptor(prototype, 'buffer').get.call(value);
  const length = Object.getOwnPropertyDescriptor(prototype, 'byteLength').get.call(value);
  check(!(typeof SharedArrayBuffer !== 'undefined' && buffer instanceof SharedArrayBuffer)
    && length > 0 && length <= 32 * 1024 * 1024, `Invalid ${label} bytes`);
  return new Uint8Array(value);
}
async function checkedJson(bytes, expected, label) {
  const hash = Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  check(hash === expected, `${label} SHA-256 mismatch`);
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}
function encoding(engine, legalMask, testOnly) {
  const before = serializeEngineState(engine);
  const moves = fastPolicyCandidates(engine).map(move => ({ point: move.point, features: [...move.features, 0] }));
  moves.push({ point: null, features: [...Array(16).fill(0), 1] });
  const observation = encodeDefensiveNeuralPosition(engine, moves, { testOnly });
  check(same(serializeEngineState(engine), before), 'Encoding changed native rule state');
  check(same(observation.legal, legalMask), 'Encoded/native legal mask mismatch');
  return observation;
}

// Only raw, independently pinned evidence is accepted. Search targets remain
// explicitly approximate and are not defensive-teacher labels. This is a
// same-native-engine in-memory consumer, not an authenticated manifest,
// split policy, durable preparer, teacher, trainer, or product route. This
// function has no internal deadline; callers must bound execution externally.
export async function prepareNativePolicyValueTargetUnits(options) {
  check(options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(key => ['kind', 'trajectoryBytes', 'trajectorySha256',
      'proofBytes', 'proofSha256', 'searchBytes', 'searchSha256', 'testOnly', 'terminalDecisionIndices'].includes(key))
    && ['native_terminal_value', 'native_immediate_win_proof-v1', 'native_search_policy-v1'].includes(options.kind)
    && hex(options.trajectorySha256) && (options.testOnly === undefined || typeof options.testOnly === 'boolean'),
  'Invalid target unit request');
  const kind = options.kind, immediate = kind === 'native_immediate_win_proof-v1';
  const search = kind === 'native_search_policy-v1';
  const hasTerminalSelection = Object.hasOwn(options, 'terminalDecisionIndices');
  check(!hasTerminalSelection || (kind === 'native_terminal_value'
    && Array.isArray(options.terminalDecisionIndices) && options.terminalDecisionIndices.length > 0
    && options.terminalDecisionIndices.every((value, i, values) => Number.isSafeInteger(value)
      && value >= 0 && (i === 0 || value > values[i - 1]))), 'Invalid terminal decision selection');
  // Snapshot the selection before awaiting hashes or replaying the input.
  const terminalSelection = hasTerminalSelection ? [...options.terminalDecisionIndices] : null;
  check(immediate ? hex(options.proofSha256) : options.proofBytes === undefined && options.proofSha256 === undefined,
    'Proof is required only for immediate-win targets');
  check(search ? hex(options.searchSha256) : options.searchBytes === undefined && options.searchSha256 === undefined,
    'Search evidence is required only for search-policy targets');
  // Snapshot both raw inputs before the first await.
  const trajectoryBytes = copyBytes(options.trajectoryBytes, 'trajectory');
  const proofBytes = immediate ? copyBytes(options.proofBytes, 'proof') : null;
  const searchBytes = search ? copyBytes(options.searchBytes, 'search') : null;
  const trajectorySha256 = options.trajectorySha256, proofSha256 = options.proofSha256;
  const searchSha256 = options.searchSha256;
  const testOnly = options.testOnly === true;
  check(globalThis.crypto?.subtle, 'WebCrypto SHA-256 is unavailable');
  const trajectory = await checkedJson(trajectoryBytes, trajectorySha256, 'Trajectory');
  const proof = immediate ? await checkedJson(proofBytes, proofSha256, 'Proof') : null;
  const searchEvidence = search ? await checkedJson(searchBytes, searchSha256, 'Search') : null;
  const extracted = extractTerminalTargets(trajectory);
  if (hasTerminalSelection) check(extracted.outcome.kind === 'natural_terminal'
    && terminalSelection.every(index => index < trajectory.actions.length), 'Terminal selection outside a natural terminal trajectory');
  const size = trajectory.settings.gridSize;
  check(testOnly ? size === 5 : size === 11, 'g5 requires testOnly; production-domain encoding is g11');
  const units = [], limits = ['Raw-byte pin matches the supplied expected hash but does not authenticate generator or config claims.',
    'No authenticated split manifest, durable preparation, product admission or strength validation is provided.',
    'Same native rule engine used for replay and checks; UNKNOWN is never a value target.'];
  if (!immediate && !search && extracted.outcome.kind !== 'natural_terminal') {
    return { schema: 'native-policy-value-target-units-v1', target_kind: kind, test_only: testOnly, runtime_admitted: false,
      trajectory_sha256: trajectorySha256, source_claims: extracted.source_claims, units, limitations: limits };
  }
  const engine = new GameEngine({ ...trajectory.settings, deferTerritoryUpdates: true });
  engine._isReplayingBatch = true;
  check(same(serializeEngineState(engine), trajectory.initial_state), 'Genesis state mismatch');
  const common = { target_kind: kind, test_only: testOnly, runtime_admitted: false, trajectory_sha256: trajectorySha256,
    source_claims: structuredClone(extracted.source_claims) };
  if (search) {
    const qualified = qualifyNativeSearchPolicy(trajectory, searchEvidence, { trajectorySha256 });
    const rows = new Map(qualified.records.map(row => [row.decision_index, row]));
    for (let i = 0; i < trajectory.actions.length; i++) {
      const row = rows.get(i);
      if (row) {
        const state = serializeEngineState(engine);
        check(same(state, row.state) && row.actor === engine.currentPlayer, 'Search replay mismatch');
        const observation = encoding(engine, row.legal_mask, testOnly);
        units.push({ ...common, ...row, search_sha256: searchSha256, observation,
          search_source_claims: structuredClone(qualified.source_claims) });
      }
      advance(i);
    }
    return { schema: 'native-policy-value-target-units-v1', target_kind: kind, test_only: testOnly,
      runtime_admitted: false, trajectory_sha256: trajectorySha256, search_sha256: searchSha256,
      source_claims: structuredClone(extracted.source_claims), units, skipped: qualified.skipped,
      limitations: [...limits, qualified.limitation] };
  }
  function advance(index) {
    const row = trajectory.actions[index];
    check(engine.currentPlayer === row.actor && same(serializeEngineState(engine), extracted.records[index].state),
      `Replay actor or state mismatch: ${index}`);
    const result = row.type === 'pass' ? engine.skipTurn() : engine.playMove(row.point);
    check(result?.success, `Replay action failed: ${index}`);
  }
  if (!immediate) {
    check(extracted.records.length === trajectory.actions.length, 'Episode record count mismatch');
    for (let i = 0; i < extracted.records.length; i++) {
      const row = extracted.records[i], state = serializeEngineState(engine);
      check(row.value_mask === true && row.policy_mask === false && row.policy_target === null
        && [-1, 0, 1].includes(row.value_target) && row.actor === engine.currentPlayer && same(state, row.state),
      `Unqualified terminal decision: ${i}`);
      if (!hasTerminalSelection || terminalSelection.includes(i)) {
        const observation = encoding(engine, row.legal_mask, testOnly);
        units.push({ ...common, decision_index: i, actor: row.actor, source_state_sha256: row.state_sha256,
          state: structuredClone(state), legal_mask: [...row.legal_mask], observation,
          policy_mask: false, policy_target: null, value_mask: true, value_target: row.value_target });
      }
      advance(i);
    }
    const finalBytes = new TextEncoder().encode(JSON.stringify(serializeEngineState(engine)));
    const finalHash = Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', finalBytes)),
      byte => byte.toString(16).padStart(2, '0')).join('');
    check(engine.gameOver && finalHash === extracted.final_state_sha256, 'Episode replay final state mismatch');
  } else {
    check(trajectory.result.kind === 'truncated', 'Immediate proof requires a truncated decision prefix');
    const qualified = qualifyNativeImmediateWin(trajectory, proof);
    for (let i = 0; i < trajectory.actions.length; i++) advance(i);
    const state = serializeEngineState(engine);
    check(!engine.gameOver && same(state, qualified.root_state) && engine.currentPlayer === qualified.root_actor,
      'Qualified root replay mismatch');
    if (qualified.policy_mask || qualified.value_mask) {
      check(qualified.policy_mask === true && qualified.value_mask === true && qualified.value_target === 1
        && Array.isArray(qualified.policy_target), 'Invalid immediate-win qualification');
      const observation = encoding(engine, qualified.legal_mask, testOnly);
      units.push({ ...common, proof_sha256: proofSha256, decision_index: trajectory.actions.length,
        actor: qualified.root_actor, source_state_sha256: qualified.root_state_sha256,
        state: structuredClone(state), legal_mask: [...qualified.legal_mask], observation,
        policy_mask: true, policy_target: [...qualified.policy_target], value_mask: true, value_target: 1 });
    } else {
      check(qualified.policy_target === null && qualified.value_target === null, 'Unqualified targets must be null');
    }
  }
  return { schema: 'native-policy-value-target-units-v1', target_kind: kind, test_only: testOnly, runtime_admitted: false,
    trajectory_sha256: trajectorySha256, ...(immediate ? { proof_sha256: proofSha256 } : {}),
    ...(hasTerminalSelection ? { terminal_decision_indices: terminalSelection } : {}),
    source_claims: structuredClone(extracted.source_claims), units, limitations: limits };
}
