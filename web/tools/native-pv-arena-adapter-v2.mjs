// Isolated persistent transport for the existing PUCT decision semantics.
// No old arena/product route is changed. Actual model parity/latency is a separate gate.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { validNativePvProfile, verifyNativePvReplay } from './native-pv-arena-adapter-v1.mjs';
import { createNativePvSessionV2 } from './native-pv-arena-session-v2.mjs';

const check = (ok, message) => { if (!ok) throw Error(message); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fields = ['searchTimeMs', 'maxSimulations', 'maxNodes', 'maxDepth', 'cPuct', 'priorMix', 'proofTimeMs'];
const searchSpec = profile => Object.fromEntries(fields.map(key => [key, profile[key]]));
const modelSource = (selected, profile) => ({
  kind: profile.maxSimulations === 0 && profile.proofTimeMs === 0
    ? 'native-policy-prior-only' : 'native-puct-policy-and-learned-value',
  candidateSha256: selected.candidateSha256, identity: selected.identity,
  embeddedBodySha256: selected.embeddedBodySha256, step: selected.step, mode: selected.mode,
  testOnly: selected.testOnly, runtimeAdmitted: false,
  limitation: 'Raw pin and embedded-byte integrity only; fit provenance and strength are not independently verified.',
});

export function verifyNativePvReplayV2(game, action, requestId, index, profile, assets) {
  const t = action?.transport, pin = assets?.byProfile?.[index];
  check(t?.schema === 'lifeline-native-pv-persistent-transport-v2' && t.runtimeAdmitted === false
    && typeof t.sessionId === 'string' && t.sessionId.length > 0 && t.requestId === requestId
    && t.candidateSha256 === pin?.candidateSha256 && t.stateHash === digest(serializeEngineState(game))
    && t.actor === game.currentPlayer && typeof t.coldRequest === 'boolean'
    && t.timings && ['sessionRequestMs', 'readyWaitMs', 'responseWaitMs', 'totalMs'].every(key =>
      Number.isFinite(t.timings[key]) && t.timings[key] >= 0), 'Corrupt persistent transport evidence');
  verifyNativePvReplay(game, action, requestId, index, profile, assets);
}

// `selected` comes from an independently checked fit/asset receipt. This factory
// only snapshots metadata; the lazy worker reads and validates its own model on
// the FIRST decide, under that request's absolute deadline. No prewarming here.
// The v1 strategy denotes unchanged search semantics; transport is explicitly v2.
export function createNativePvAdapterSessionV2(profile, selected, { workerFactory } = {}) {
  check(validNativePvProfile(profile), 'Invalid frozen native PUCT profile');
  const frozenProfile = Object.freeze(structuredClone(profile));
  check(selected && resolve(selected.candidatePath) === resolve(profile.candidatePath)
    && selected.candidateSha256 === profile.candidateSha256 && hex(selected.identity)
    && hex(selected.embeddedBodySha256) && selected.testOnly === profile.testOnly
    && selected.size === (profile.testOnly ? 5 : 11) && Number.isSafeInteger(selected.step)
    && selected.step > 0 && ['head_only', 'joint'].includes(selected.mode), 'Invalid pinned asset metadata');
  const pin = Object.freeze({ ...selected, candidatePath: resolve(selected.candidatePath) });
  const session = createNativePvSessionV2({ candidatePath: pin.candidatePath,
    candidateSha256: pin.candidateSha256, identity: pin.identity, testOnly: pin.testOnly, workerFactory });
  let closed = false, busy = false, accepted = 0;
  async function close() { closed = true; await session.close(); }
  async function decide(game, requestId, { started = performance.now(), timeoutMs = frozenProfile.timeLimitMs, signal } = {}) {
    check(!closed && !busy, 'Adapter session closed or busy');
    const entered = performance.now();
    check(Number.isFinite(started) && started <= entered && timeoutMs === frozenProfile.timeLimitMs,
      'Invalid decision response budget');
    check(game?.gridSize === pin.size && !game.gameOver, 'Incompatible live state');
    const deadline = started + timeoutMs;
    const before = game._captureReplayState(), state = serializeEngineState(game), stateHash = digest(state);
    const preparationMs = performance.now() - started;
    if (performance.now() >= deadline) {
      await close(); return { status: 'timeout', preparationMs, returnedMs: performance.now() - started,
        workerMs: 0, validationMs: 0, detail: 'Response budget expired before persistent worker request' };
    }
    busy = true;
    const workerStarted = performance.now();
    let returnedMs = null, validationStarted = null;
    const timing = () => ({ preparationMs, returnedMs: returnedMs ?? performance.now() - started,
      workerMs: (validationStarted ?? performance.now()) - workerStarted,
      validationMs: validationStarted == null ? 0 : performance.now() - validationStarted,
      totalMs: performance.now() - started });
    try {
      const message = await session.decide({ requestId, state, stateHash, actor: state.currentPlayer,
        deadline, search: searchSpec(frozenProfile), signal });
      returnedMs = performance.now() - started; validationStarted = performance.now();
      if (performance.now() >= deadline) {
        await close(); return { status: 'timeout', ...timing(), detail: 'Late persistent worker result' };
      }
      check(message.type === 'result' && typeof message.sessionId === 'string' && message.sessionId.length > 0
        && message.candidateSha256 === pin.candidateSha256 && message.candidateIdentity === pin.identity
        && message.embeddedBodySha256 === pin.embeddedBodySha256 && message.testOnly === pin.testOnly
        && isDeepStrictEqual(message.searchSpec, searchSpec(frozenProfile))
        && digest(serializeEngineState(game)) === stateHash, 'Persistent worker metadata or live state changed');
      const evidence = { requestId: message.requestId, stateHash: message.stateHash, actor: message.actor,
        candidateSha256: message.candidateSha256, candidateIdentity: message.candidateIdentity,
        embeddedBodySha256: message.embeddedBodySha256, searchSpec: message.searchSpec, search: message.search };
      const result = { status: 'action', type: message.search?.selected_action?.type,
        point: message.search?.selected_action?.point, workerEvidence: evidence,
        searchStats: { source: message.search?.decision_source, budget: message.search?.budget },
        modelSource: modelSource(pin, frozenProfile) };
      // Reuse the same legal roots, PASS, visits and provenance validation as v1.
      // This is evidence validation, not a claim that the new numeric path has
      // already passed actual-model parity or a native replay experiment.
      verifyNativePvReplay(game, result, requestId, 0, frozenProfile, { byProfile: { 0: pin } });
      check(digest(serializeEngineState(game)) === stateHash, 'Validation changed live rule state');
      if (performance.now() >= deadline) {
        await close(); return { status: 'timeout', ...timing(), detail: 'Validation exceeded response budget' };
      }
      const transport = { schema: 'lifeline-native-pv-persistent-transport-v2', sessionId: message.sessionId,
        requestId, candidateSha256: pin.candidateSha256, stateHash, actor: state.currentPlayer,
        coldRequest: accepted === 0, timings: structuredClone(message.timings ?? message.times),
        runtimeAdmitted: false };
      verifyNativePvReplayV2(game, { ...result, transport }, requestId, 0, frozenProfile, { byProfile: { 0: pin } });
      if (performance.now() >= deadline) {
        await close(); return { status: 'timeout', ...timing(), detail: 'Transport verification exceeded response budget' };
      }
      accepted++;
      return { ...result, ...timing(), transport };
    } catch (error) {
      await close();
      const status = error.code === 'NATIVE_PV_TIMEOUT' ? 'timeout'
        : error.code === 'NATIVE_PV_ABORTED' ? 'cancelled'
          : ['NATIVE_PV_WORKER', 'NATIVE_PV_CLOSED'].includes(error.code) ? 'error' : 'identity-error';
      return { status, ...timing(), detail: String(error.message), errorCode: error.code ?? null };
    } finally {
      busy = false;
      check(isDeepStrictEqual(game._captureReplayState(), before), 'Persistent decision changed live engine state');
    }
  }
  return Object.freeze({ metadata: Object.freeze({ transportVersion: 2, candidateSha256: pin.candidateSha256,
    identity: pin.identity, size: pin.size, testOnly: pin.testOnly, runtimeAdmitted: false }), decide, close });
}
