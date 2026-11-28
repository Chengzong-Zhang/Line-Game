import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, readdir, rename } from 'node:fs/promises';
import { resolve, dirname, relative, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { json, unseal, seal, immutable, sha, loadRuntime, encode, restoreEngine } from './multiplayer-data-lib.mjs';

export function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])]));
  return value;
}
export const digest = value => sha(JSON.stringify(stable(value)));
export function normalizedState(state) {
  const { edgesBlack, edgesWhite, edgesPurple, ...copy } = state;
  return { ...copy, gridEntries: [...copy.gridEntries].sort(([a], [b]) => a.localeCompare(b)),
    edges: Object.fromEntries(Object.entries(copy.edges).map(([p, edges]) => [p, [...edges].sort()])),
    historyHashes: [...copy.historyHashes].sort(), resignedPlayers: [...copy.resignedPlayers].sort() };
}
export function sampleSignatures(state, encoded) {
  const visible = { features: encoded.features.map(row => row.map(Math.fround)),
    relations: encoded.relations.map(r => r.map(neighbors => [...neighbors].sort((a, b) => a - b))) };
  const legal = [...encoded.legal].sort((a, b) => a - b);
  return { stateHash: digest(normalizedState(state)), stateLegalHash: digest({ state: normalizedState(state), legal }),
    modelObservationHash: digest(visible), modelInputLegalHash: digest({ ...visible, legal }) };
}
export function tasksFor(config) {
  return config.splits.flatMap((split, replica) => config.playerCounts.map(playerCount => ({
    id: `late-p${playerCount}-s${config.gridSize}-r${replica}-${split}`, playerCount, gridSize: config.gridSize,
    replica, split, seed: config.seed + playerCount * 10000 + replica,
  })));
}
export async function freezeLateSnapshot(sourceRun, run) {
  const index = unseal(await json(resolve(sourceRun, 'frozen-files.json'))), target = resolve(run, 'frozen');
  for (const [name, hash] of Object.entries(index)) {
    const bytes = await readFile(resolve(sourceRun, 'frozen', name)); assert.equal(sha(bytes), hash);
    const destination = resolve(target, name); assert(!relative(target, destination).startsWith('..'));
    const previous = await readFile(destination).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
    if (previous) assert.equal(sha(previous), hash, 'Frozen snapshot cannot be overwritten');
    else { await mkdir(dirname(destination), { recursive: true }); await writeFile(destination, bytes, { flag: 'wx' }); }
  }
  await writeFile(resolve(target, 'package.json'), '{"type":"module"}\n');
  await immutable(resolve(run, 'frozen-files.json'), seal(index)); return index;
}
export async function loadLateRuntime(run) {
  const source = resolve(run, 'frozen'), frozen = unseal(await json(resolve(run, 'frozen-files.json')));
  for (const [name, hash] of Object.entries(frozen)) assert.equal(sha(await readFile(resolve(source, name))), hash, `Frozen drift ${name}`);
  globalThis.fetch = async input => {
    const url = new URL(input), path = fileURLToPath(url), key = relative(source, path);
    assert.equal(url.protocol, 'file:'); assert(!relative(resolve(source, 'assets/research-ai'), path).startsWith('..'));
    assert(Object.hasOwn(frozen, key)); const bytes = await readFile(path); assert.equal(sha(bytes), frozen[key]);
    return new Response(bytes, { status: 200 });
  };
  const runtime = await loadRuntime(source);
  Object.assign(runtime, await import(pathToFileURL(resolve(source, 'MultiplayerRuntime.js')).href),
    await import(pathToFileURL(resolve(source, 'MultiplayerModel.js')).href));
  const manifest = await json(resolve(source, 'assets/research-ai/multiplayer-v1/manifest.json'));
  const spec = manifest.models.find(m => m.id === 'multiplayer-ultimate-v1'); assert(spec);
  const raw = await readFile(resolve(source, 'assets/research-ai/multiplayer-v1', spec.asset)); assert.equal(sha(raw), spec.asset_sha256);
  const model = runtime.createMultiplayerModel(spec, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  return { runtime, frozen, source, model, modelSpec: spec };
}
export async function quarantineLateTemps(run, directory = run) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    if (['frozen', 'interrupted-writes'].includes(item.name)) continue;
    const path = resolve(directory, item.name);
    if (item.isDirectory()) await quarantineLateTemps(run, path);
    else if (item.name.endsWith('.tmp')) {
      const target = resolve(run, 'interrupted-writes', `${Date.now()}-${relative(run, path).replaceAll(sep, '_')}`);
      await mkdir(dirname(target), { recursive: true }); await rename(path, target);
    }
  }
}
export function encodedState(runtime, state) {
  // Exclusion uses the conservative observation signature without legal mask.
  // No opponent action, label, score or trajectory is transferred into new play.
  const engine = restoreEngine(runtime, state);
  return { state: runtime.serializeEngineState(engine), encoded: encode(engine, []) };
}
