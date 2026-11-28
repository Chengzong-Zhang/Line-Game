// Source preparation only. Frozen parents and production sources are untouched.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = name => readFile(new URL(name, import.meta.url));
const put = async (name, value) => {
  const bytes = Buffer.from(value), old = await read(name).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
  if (old) assert.equal(sha(old), sha(bytes), `Preserve prepared ${name}`);
  else await writeFile(new URL(name, import.meta.url), bytes, { flag: 'wx' });
};
const replace = (text, a, b) => { assert.equal(text.split(a).length, 2, a); return text.replace(a, b); };
const parentBytes = await read('./hard-deferred-root-v1.manifest.json'), parent = JSON.parse(parentBytes);
const parentSourceHashes = {};
for (const [name, hash] of Object.entries(parent.sourceHashes)) {
  const bytes = await read(name);
  if (name === '../../web前端/MultiplayerRuntime.js') {
    // The intervening admission patch changes Ultimate only. Verify that
    // removing precisely those additions reconstructs the frozen parent.
    // The real imported file keeps admission enabled and is pinned below.
    let reconstructed = bytes.toString();
    for (const addition of [
      'import { createUltimateAdmissionGuard } from "./MultiplayerUltimateAdmission.js?v=20261023-admission1";\n',
      'const ultimateAdmission=createUltimateAdmissionGuard();\n',
      '    const admission=ultimateAdmission.checkProfile({strategy:"multiplayer",modelId},engine,model.spec);\n' +
        '    if(!admission.allowed){const error=new Error(admission.message);error.code=admission.code;throw error;}\n'
    ]) reconstructed = replace(reconstructed, addition, '');
    assert.equal(sha(reconstructed), hash, 'Only the known Ultimate admission patch may differ');
  } else assert.equal(sha(bytes), hash, name);
  parentSourceHashes[name] = sha(bytes);
}
let search = (await read('../../web前端/MultiplayerSearch.js')).toString().replaceAll('from "./', 'from "../../web前端/');
search = 'import { installNativeEdgeGeometry } from "./NativeEdgeGeometryV1.mjs";\n' + search;
search = replace(search, '  return engine;\n}', '  installNativeEdgeGeometry(engine);\n  return engine;\n}');
await put('./MultiplayerEdgeGeometrySearch.generated.mjs', search);
for (const [from, to] of [
  ['./HardDeadlineFallbackV2.mjs', './HardEdgeGeometryFallback.generated.mjs'],
  ['./MultiplayerHardDeferredRootRollout.generated.mjs', './MultiplayerHardEdgeGeometryRollout.generated.mjs']
]) await put(to, replace((await read(from)).toString(), 'from "../../web前端/MultiplayerSearch.js"',
  'from "./MultiplayerEdgeGeometrySearch.generated.mjs"'));
let runtime = (await read('./MultiplayerHardDeferredRootRuntime.generated.mjs')).toString();
runtime = replace(runtime, './HardDeadlineFallbackV2.mjs', './HardEdgeGeometryFallback.generated.mjs');
runtime = replace(runtime, './MultiplayerHardDeferredRootRollout.generated.mjs', './MultiplayerHardEdgeGeometryRollout.generated.mjs');
runtime = replace(runtime, 'id: "multiplayer-hard-deferred-root-v1-experiment"', 'id: "multiplayer-hard-edge-geometry-v1-experiment"');
await put('./MultiplayerHardEdgeGeometryRuntime.generated.mjs', runtime);
const sourceHashes = { ...parentSourceHashes, './hard-deferred-root-v1.manifest.json': sha(parentBytes),
  '../../web前端/MultiplayerUltimateAdmission.js': sha(await read('../../web前端/MultiplayerUltimateAdmission.js')) };
for (const name of ['./NativeEdgeGeometryV1.mjs', './prepare-hard-edge-geometry-v1.mjs',
  './MultiplayerEdgeGeometrySearch.generated.mjs', './HardEdgeGeometryFallback.generated.mjs',
  './MultiplayerHardEdgeGeometryRollout.generated.mjs', './MultiplayerHardEdgeGeometryRuntime.generated.mjs']) sourceHashes[name] = sha(await read(name));
await put('./hard-edge-geometry-v1.manifest.json', JSON.stringify({ schema: 'lifeline-hard-edge-geometry-v1',
  status: 'PREPARED_NOT_RUN', parentManifestSha256: sha(parentBytes), sourceHashes,
  parentRuntimeMigration: 'Only the independently tested Ultimate admission additions; original Medium factory is byte-identical.',
  scope: 'Cache only immutable edge endpoints and line coordinate keys; rebuild native adjacency and live occupancy every call.',
  settings: { timeMs: 650, rolloutPlies: [12,24], candidateCap: null, rootOrderChanged: false, maximumGeometryEntries: 2048 },
  limits: ['No performance, correctness, strength or integration claim from preparation.',
    'Retains deferred native root validation; does not inherit previous line/probe-node caches.',
    'No board, legality, connectivity, edge membership or Superko result is cached.'] }, null, 2) + '\n');
console.log(JSON.stringify({ status: 'PREPARED_NOT_RUN', sourceCount: Object.keys(sourceHashes).length }));
