import { createLocalGameSession } from './core.js';
import { checksum, utf8 } from './integrity.js';
import { validateSettings, validateTopologyLocalGameSession, TOPOLOGY_LOCAL_SESSION_FORMAT, MODES, MAX_ACTIONS } from './state.js';
import { validateControllers } from './controllers.js';
import { validatePlayProgress, validateUndoUsage } from './play-options.js';
import { isVerifiedComputedSession } from './scheduler.js';

const PREFIX = 'lifeline-wechat-session-v1';
const LIMIT = 2 * 1024 * 1024;
const verifiedSaveSessions = new WeakMap();

// Only evidence of malformed data authorizes falling back to a predecessor.
// Unknown runtime/resource failures must leave the checkpoint protected.
export function isDamagedRecord(error) {
  return error instanceof SyntaxError || /^(?:SAVE_HASH|SAVE_TOO_LARGE|INVALID_[A-Z_]+|BOARD_HASH_MISMATCH|TOPOLOGY_STATE_MISMATCH|TOPOLOGY_ROOT_MODE_UNSUPPORTED|TOPOLOGY_STARTS_MUST_BE_IN_BOARD_DEFINITION|WRONG_PLAYER|SUPERKO_VIOLATION|GAME_OVER)(?::\d+)?$/.test(error?.code || error?.message || '');
}

function validateTopologyControllers(value, settings) {
  if (value == null) return null;
  const players = ['BLACK', 'WHITE', 'PURPLE', 'GREEN', 'ORANGE', 'CYAN'].slice(0, settings.playerCount);
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== players.length
    || !players.every(player => ['human', 'topology-generic'].includes(value[player]))) throw new Error('INVALID_CONTROLLERS');
  return value;
}

function validateEnvelope(payload) {
  const session = payload?.session;
  if (!MODES.includes(payload?.mode) || !['easy', 'normal', 'simple', 'medium', 'hard'].includes(payload.difficulty)
    || !Array.isArray(session?.actions) || session.actions.length > MAX_ACTIONS) throw new Error('INVALID_SAVE');
  if (payload.sourceReplay !== undefined && (typeof payload.sourceReplay !== 'string'
    || payload.sourceReplay.length > LIMIT)) throw new Error('INVALID_SAVE');
}

export function validateTopologyMetadata(payload, settings) {
  validateEnvelope(payload);
  validateTopologyControllers(payload.controllers, settings);
  validatePlayProgress(payload.progress, settings);
  validateUndoUsage(payload.undoUsage, settings);
}

export function validateSave(payload) {
  const session = payload?.session;
  validateEnvelope(payload);
  if (session.format === TOPOLOGY_LOCAL_SESSION_FORMAT) {
    if (session.topologyState === undefined && (typeof session.stateHash !== 'string' || !session.stateHash))
      throw new Error('INVALID_TOPOLOGY_STATE');
    const stateHash = session.topologyState === undefined ? session.stateHash : checksum(session.topologyState);
    if (session.stateHash !== undefined && session.stateHash !== stateHash)
      throw new Error('TOPOLOGY_STATE_MISMATCH');
    // Replay the full log once, then compare the complete canonical state hash.
    // A legacy snapshot is checked against the same hash without constructing
    // a second full engine solely to restore that redundant snapshot.
    if (verifiedSaveSessions.get(payload) === checksum(session)) {
      validateTopologyMetadata(payload, session.settings);
      return payload;
    }
    const topology = validateTopologyLocalGameSession({ ...session, topologyState: undefined });
    if (stateHash !== topology.stateHash)
      throw new Error('TOPOLOGY_STATE_MISMATCH');
    validateTopologyMetadata(payload, topology.settings);
    return payload;
  }
  if (session.format !== 'lifeline-local-session' || ![1, 2].includes(session.schemaVersion)) throw new Error('INVALID_SAVE');
  validateSettings(session.settings);
  validateControllers(payload.controllers, session.settings);
  validatePlayProgress(payload.progress, session.settings);
  validateUndoUsage(payload.undoUsage, session.settings);
  createLocalGameSession(session.settings, session.actions);
  return payload;
}

// This authority is established by the actual scheduler's matching Worker
// response. JSON files and copied response objects cannot seed the cache.
export function trustComputedSave(payload, result) {
  validateEnvelope(payload);
  if (payload.session.format !== TOPOLOGY_LOCAL_SESSION_FORMAT) return validateSave(payload);
  const session = { ...payload.session,
    stateHash: payload.session.stateHash ?? (payload.session.topologyState && checksum(payload.session.topologyState)),
    topologyProtocolVersion: payload.session.topologyProtocolVersion ?? result?.topologyProtocolVersion };
  if (!isVerifiedComputedSession(result, session)) throw new Error('UNVERIFIED_COMPUTE_RESULT');
  if (payload.session.topologyState !== undefined
    && checksum(payload.session.topologyState) !== session.stateHash) throw new Error('TOPOLOGY_STATE_MISMATCH');
  validateTopologyMetadata(payload, payload.session.settings);
  verifiedSaveSessions.set(payload, checksum(payload.session));
  return payload;
}

// Settings and the complete action log reconstruct every root, path, turn and
// Superko entry. Keep their verified final hash, without duplicating the full
// derived topology state in each native-storage slot.
function checkpointPayload(payload) {
  if (payload?.session?.format !== TOPOLOGY_LOCAL_SESSION_FORMAT) return payload;
  const { topologyState, ...session } = payload.session;
  if (session.stateHash === undefined && topologyState !== undefined) session.stateHash = checksum(topologyState);
  return { ...payload, session };
}

export class SaveStore {
  constructor(storage) { this.storage = storage; this.validatedRaw = new Map(); this.validationFailures = new Map(); }
  async readAsync(validate) {
    const observed = new Map();
    for (let slot = 0; slot < 2; slot++) {
      let raw;
      try { raw = this.storage.get(`${PREFIX}-${slot}`); } catch (_) { continue; }
      observed.set(slot, raw);
      if (!raw || this.validatedRaw.get(slot) === raw) continue;
      let record;
      try {
        if (typeof raw !== 'string' || raw.length > LIMIT) continue;
        record = JSON.parse(raw);
        if (record.version !== 1 || !Number.isSafeInteger(record.sequence) || record.sequence < 1
          || record.hash !== checksum({ sequence: record.sequence, payload: record.payload })) continue;
        if (record.payload?.session?.format !== TOPOLOGY_LOCAL_SESSION_FORMAT) continue;
        const result = await validate(record.payload);
        trustComputedSave(record.payload, result);
        this.validatedRaw.set(slot, raw);
        this.validationFailures.delete(slot);
      } catch (error) { this.validationFailures.set(slot, { raw, error }); }
    }
    for (const [slot, raw] of observed) {
      if (this.storage.get(`${PREFIX}-${slot}`) !== raw) throw new Error('SAVE_READ_FAILED');
    }
    return this.read();
  }
  read() {
    const valid = [], invalid = [], unreadable = [];
    for (let slot = 0; slot < 2; slot++) {
      let raw;
      try { raw = this.storage.get(`${PREFIX}-${slot}`); }
      catch (_) { unreadable.push(slot); continue; }
      if (raw === undefined || raw === null || raw === '') {
        this.validatedRaw.delete(slot); this.validationFailures.delete(slot); continue;
      }
      try {
        if (typeof raw !== 'string' || raw.length > LIMIT) throw new Error('SAVE_TOO_LARGE');
        const failure = this.validationFailures.get(slot);
        if (failure?.raw === raw) throw failure.error;
        this.validationFailures.delete(slot);
        // Parse a fresh object even on a cache hit: callers must never be able
        // to mutate a previously validated payload held by this store.
        const record = JSON.parse(raw);
        if (this.validatedRaw.get(slot) !== raw) {
          // Old v1 writers bounded JS characters, so keep their read contract.
          // The separate new-write budget below counts actual UTF-8 bytes.
          if (record.version !== 1 || !Number.isSafeInteger(record.sequence) || record.sequence < 1
            || record.hash !== checksum({ sequence: record.sequence, payload: record.payload })) throw new Error('SAVE_HASH');
          validateSave(record.payload);
          this.validatedRaw.set(slot, raw);
        }
        valid.push({ ...record, slot });
      } catch (error) {
        this.validatedRaw.delete(slot);
        (isDamagedRecord(error) ? invalid : unreadable).push(slot);
      }
    }
    valid.sort((a, b) => b.sequence - a.sequence);
    if (!valid.length && unreadable.length) throw new Error('SAVE_READ_FAILED');
    return { records: valid, damaged: invalid, unreadable, payload: valid[0]?.payload || null };
  }
  save(payload, { skipUnchanged = false } = {}) {
    const stored = this.read();
    // An unreadable slot may hold a newer checkpoint. Never classify it as
    // empty/corrupt or overwrite it while its contents are unknown.
    if (stored.unreadable.length) throw new Error('SAVE_READ_FAILED');
    const compact = checkpointPayload(payload);
    if (payload?.session?.topologyState !== undefined && payload.session.stateHash !== undefined
      && checksum(payload.session.topologyState) !== payload.session.stateHash) throw new Error('TOPOLOGY_STATE_MISMATCH');
    const { records } = stored;
    const currentIsCompact = records[0]?.payload.session.format !== TOPOLOGY_LOCAL_SESSION_FORMAT
      || records[0]?.payload.session.topologyState === undefined;
    if (skipUnchanged && !stored.damaged.length && currentIsCompact && records[0]
      && checksum(checkpointPayload(records[0].payload)) === checksum(compact)) return records[0].sequence;
    if (skipUnchanged && compact.session?.format === TOPOLOGY_LOCAL_SESSION_FORMAT && records[0]
      && checksum(checkpointPayload(records[0].payload).session) === checksum(compact.session)) {
      // The rules/settings/log/hash are byte-identical to a confirmed record;
      // a ticking clock only needs its updated metadata checked and saved.
      validateTopologyMetadata(payload, records[0].payload.session.settings);
    } else validateSave(payload);
    const sequence = (records[0]?.sequence || 0) + 1;
    const slot = records.length ? 1 - records[0].slot : 0;
    if (!Number.isSafeInteger(sequence)) throw new Error('INVALID_SAVE');
    const record = { version: 1, sequence, payload: compact, hash: checksum({ sequence, payload: compact }) };
    const raw = JSON.stringify(record);
    if (utf8(raw).length > LIMIT) throw new Error('SAVE_TOO_LARGE');
    this.storage.set(`${PREFIX}-${slot}`, raw);
    if (this.storage.get(`${PREFIX}-${slot}`) !== raw) throw new Error('SAVE_WRITE_FAILED');
    this.validatedRaw.set(slot, raw);
    return sequence;
  }
}
