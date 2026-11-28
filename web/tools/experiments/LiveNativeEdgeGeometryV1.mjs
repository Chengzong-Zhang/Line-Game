// EXPERIMENT ONLY. No product import, search budget or move protocol is changed.
// Cache raw lattice segments; filter against the current board on every use.
import { GameEngine } from '../../web前端/GameEngine.js';

export const LIVE_NATIVE_EDGE_GEOMETRY_ID = 'live-native-edge-geometry-v1';

const installations = new WeakMap();
const replacedNames = ['_cleanupBrokenEdges', '_getOpponentConnectedPieces'];
const dependencyNames = ['_getState', 'getLinePoints', 'canConnect', 'isValidPosition',
  '_getPlayerStates', '_getEdges', '_getInitialPosition'];
const nativeNames = [...replacedNames, ...dependencyNames];
const pointKey = point => `${point[0]},${point[1]}`;
const parsePoint = key => key.split(',').map(Number);

export function installLiveNativeEdgeGeometry(engine, {
  nativePrototype = GameEngine.prototype,
  maximumEntries = 2048,
  maximumCoordinates = 65536,
} = {}) {
  if (!Number.isSafeInteger(maximumEntries) || maximumEntries < 1
    || !Number.isSafeInteger(maximumCoordinates) || maximumCoordinates < 1) {
    throw new Error('Invalid live edge geometry limits');
  }
  const previous = installations.get(engine);
  if (previous) {
    if (previous.nativePrototype === nativePrototype
      && previous.maximumEntries === maximumEntries
      && previous.maximumCoordinates === maximumCoordinates
      && previous.isCurrent()) return previous.handle;
    throw new Error('Conflicting or inactive live edge geometry installation; uninstall first');
  }
  if (!nativePrototype || !Object.prototype.isPrototypeOf.call(nativePrototype, engine)) {
    throw new Error('Explicit nativePrototype must belong to this engine');
  }
  const native = {}, originalDescriptors = {};
  for (const name of nativeNames) {
    const descriptor = Object.getOwnPropertyDescriptor(nativePrototype, name);
    if (typeof descriptor?.value !== 'function' || engine[name] !== descriptor.value) {
      throw new Error(`Live edge geometry requires native ${name}`);
    }
    native[name] = descriptor.value;
  }
  // Validate both writes before either one. Ordinary own data descriptors are
  // restored exactly; accessors/non-configurable properties are not supported.
  for (const name of replacedNames) {
    const descriptor = Object.getOwnPropertyDescriptor(engine, name);
    if (descriptor && (!Object.hasOwn(descriptor, 'value') || !descriptor.configurable)) {
      throw new Error(`Cannot safely replace ${name}`);
    }
    if (!descriptor && !Object.isExtensible(engine)) {
      throw new Error(`Cannot install ${name} on a non-extensible engine`);
    }
    originalDescriptors[name] = descriptor;
  }

  const cache = new Map();
  const counters = { calls: 0, hits: 0, misses: 0, evictions: 0, bypasses: 0,
    fallbackCalls: 0, invalidations: 0 };
  let coordinateCount = 0, status = 'active', fallbackReason = null;
  let uninstallReceipt = null;
  const wrappers = {};
  const clear = () => { cache.clear(); coordinateCount = 0; };
  const owns = name => Object.getOwnPropertyDescriptor(engine, name)?.value === wrappers[name];
  const unchanged = () => replacedNames.every(owns)
    && nativeNames.every(name => nativePrototype[name] === native[name])
    && dependencyNames.every(name => engine[name] === native[name]);
  const useCache = receiver => {
    if (receiver !== engine || status !== 'active') return false;
    if (unchanged()) return true;
    // Live playMove is not an exception transaction. Drift must never introduce
    // a new guard exception after native move code has already written state.
    status = 'fallback';
    fallbackReason = 'native-method-or-wrapper-changed';
    counters.invalidations++;
    clear();
    return false;
  };
  const delegate = (name, receiver, args) => {
    counters.fallbackCalls++;
    let callee = native[name];
    if (receiver === engine && !originalDescriptors[name]) {
      // Do not skip a later inherited helper replacement. Do not dispatch via
      // engine[name]: a foreign own wrapper may be calling this saved wrapper.
      const prototype = Object.getPrototypeOf(engine);
      const inherited = prototype ? Reflect.get(prototype, name, receiver) : undefined;
      if (inherited !== wrappers[name]) callee = inherited;
    }
    return Reflect.apply(callee, receiver, args);
  };

  const geometryReceiver = Object.freeze({
    canConnect: native.canConnect,
    isValidPosition: () => true,
  });
  const rawSegment = edge => {
    counters.calls++;
    const hit = cache.get(edge);
    if (hit) { counters.hits++; return hit; }
    counters.misses++;
    // Bound retained endpoint text as well as entry/coordinate counts. Native
    // noncanonical/malformed/oversized inputs remain on the native slow path.
    if (typeof edge !== 'string' || edge.length > 80) return null;
    const parts = edge.split('|');
    if (parts.length !== 2) return null;
    const [a, b] = parts, start = parsePoint(a), end = parsePoint(b);
    if (start.length !== 2 || end.length !== 2
      || ![...start, ...end].every(Number.isSafeInteger)
      || pointKey(start) !== a || pointKey(end) !== b) return null;
    const length = native.canConnect(start, end)
      ? Math.max(Math.abs(start[0] - end[0]), Math.abs(start[1] - end[1])) + 1 : 0;
    if (!Number.isSafeInteger(length) || length > maximumCoordinates) return null;
    const keys = native.getLinePoints.call(geometryReceiver, start, end).map(pointKey);
    // FIFO: a hit intentionally does not change insertion order.
    while (cache.size >= maximumEntries || coordinateCount + keys.length > maximumCoordinates) {
      const first = cache.keys().next().value;
      coordinateCount -= cache.get(first).keys.length;
      cache.delete(first);
      counters.evictions++;
    }
    const segment = { a, b, keys };
    cache.set(edge, segment);
    coordinateCount += keys.length;
    return segment;
  };
  const currentKeys = edge => {
    const segment = rawSegment(edge);
    if (segment) {
      // Native getLinePoints performs ALL membership checks before .every
      // examines occupancy. Do not fuse this filtering with an early exit.
      return segment.keys.filter(key => engine.positionKeys.has(key));
    }
    counters.bypasses++;
    const [a, b] = edge.split('|');
    return engine.getLinePoints(parsePoint(a), parsePoint(b)).map(pointKey);
  };
  const endpoints = edge => {
    const cached = cache.get(edge);
    if (cached) return cached;
    const [a, b] = edge.split('|');
    return { a, b };
  };

  wrappers._cleanupBrokenEdges = function(player) {
    if (!useCache(this)) return delegate('_cleanupBrokenEdges', this, arguments);
    const { node, line } = this._getPlayerStates(player), edgeSet = this._getEdges(player);
    for (const edge of [...edgeSet]) {
      if (!currentKeys(edge).every(key => {
        const state = this.grid.get(key);
        return state === node || state === line;
      })) edgeSet.delete(edge);
    }
  };
  wrappers._getOpponentConnectedPieces = function(opponent) {
    if (!useCache(this)) return delegate('_getOpponentConnectedPieces', this, arguments);
    const { node } = this._getPlayerStates(opponent), initial = this._getInitialPosition(opponent);
    if (this._getState(initial) !== node) return new Set();
    this._cleanupBrokenEdges(opponent);
    const edgeSet = this._getEdges(opponent), adjacency = new Map();
    for (const edge of edgeSet) {
      const { a, b } = endpoints(edge);
      if (!adjacency.has(a)) adjacency.set(a, []);
      if (!adjacency.has(b)) adjacency.set(b, []);
      adjacency.get(a).push(b); adjacency.get(b).push(a);
    }
    const initialKey = pointKey(initial), aliveNodes = new Set([initialKey]), queue = [initialKey];
    for (let head = 0; head < queue.length; head++) {
      for (const next of adjacency.get(queue[head]) ?? []) {
        if (!aliveNodes.has(next)) { aliveNodes.add(next); queue.push(next); }
      }
    }
    const alive = new Set(aliveNodes);
    for (const edge of edgeSet) {
      const { a, b } = endpoints(edge);
      if (aliveNodes.has(a) && aliveNodes.has(b)) for (const key of currentKeys(edge)) alive.add(key);
    }
    return alive;
  };

  const restore = name => {
    const descriptor = originalDescriptors[name];
    if (descriptor) Object.defineProperty(engine, name, descriptor);
    else if (!Reflect.deleteProperty(engine, name)) throw new Error(`Cannot restore ${name}`);
  };
  const handle = Object.freeze({
    id: LIVE_NATIVE_EDGE_GEOMETRY_ID,
    get stats() { return Object.freeze({ ...counters }); },
    get size() { return cache.size; },
    get coordinateCount() { return coordinateCount; },
    get active() { return status === 'active' && unchanged(); },
    get status() { return status; },
    get fallbackReason() { return fallbackReason; },
    get limits() { return Object.freeze({ maximumEntries, maximumCoordinates }); },
    uninstall() {
      if (uninstallReceipt) return uninstallReceipt;
      status = 'uninstalled';
      clear();
      const restored = [], foreign = [], failed = [];
      for (const name of replacedNames) {
        if (!owns(name)) { foreign.push(name); continue; }
        try { restore(name); restored.push(name); }
        catch (error) { failed.push(Object.freeze({ name, message: String(error.message) })); }
      }
      installations.delete(engine);
      // Saved wrappers remain safe native delegates even after removal; never
      // overwrite a later wrapper that may still hold a reference to one.
      uninstallReceipt = Object.freeze({ restored: Object.freeze(restored),
        foreign: Object.freeze(foreign), failed: Object.freeze(failed) });
      return uninstallReceipt;
    },
  });
  const installed = [];
  try {
    for (const name of replacedNames) {
      const descriptor = originalDescriptors[name];
      Object.defineProperty(engine, name, descriptor
        ? { ...descriptor, value: wrappers[name] }
        : { value: wrappers[name], writable: true, configurable: true, enumerable: false });
      installed.push(name);
    }
  } catch (error) {
    status = 'uninstalled';
    for (const name of installed.reverse()) if (owns(name)) restore(name);
    throw error;
  }
  installations.set(engine, { nativePrototype, maximumEntries, maximumCoordinates, handle,
    isCurrent: () => status === 'active' && unchanged() });
  return handle;
}
