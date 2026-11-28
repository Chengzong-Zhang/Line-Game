// File-only independent audit. Does not import or execute gameplay/search code.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const directory = dirname(fileURLToPath(import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const inputs = {};
async function read(path) {
  const absolute = resolve(directory, path), bytes = await readFile(absolute);
  inputs[relative(ROOT, absolute).replaceAll('\\', '/')] = sha(bytes);
  return bytes;
}
const replace = (source, before, after) => {
  assert.equal(source.split(before).length, 2, `Exactly one replacement: ${before}`);
  return source.replace(before, after);
};
const manifestBytes = await read('./hard-edge-geometry-v1.manifest.json');
const manifest = JSON.parse(manifestBytes);
for (const [path, hash] of Object.entries(manifest.sourceHashes)) assert.equal(sha(await read(path)), hash, path);
const parent = JSON.parse(await read('./hard-deferred-root-v1.manifest.json'));
assert.equal(manifest.parentManifestSha256, sha(await read('./hard-deferred-root-v1.manifest.json')));
let runtimeSource = (await read('../../web前端/MultiplayerRuntime.js')).toString();
for (const addition of [
  'import { createUltimateAdmissionGuard } from "./MultiplayerUltimateAdmission.js?v=20261023-admission1";\n',
  'const ultimateAdmission=createUltimateAdmissionGuard();\n',
  '    const admission=ultimateAdmission.checkProfile({strategy:"multiplayer",modelId},engine,model.spec);\n'
    + '    if(!admission.allowed){const error=new Error(admission.message);error.code=admission.code;throw error;}\n'
]) runtimeSource = replace(runtimeSource, addition, '');
assert.equal(sha(runtimeSource), parent.sourceHashes['../../web前端/MultiplayerRuntime.js']);
let search = (await read('../../web前端/MultiplayerSearch.js')).toString().replaceAll('from "./', 'from "../../web前端/');
search = 'import { installNativeEdgeGeometry } from "./NativeEdgeGeometryV1.mjs";\n' + search;
search = replace(search, '  return engine;\n}', '  installNativeEdgeGeometry(engine);\n  return engine;\n}');
assert.equal(search, (await read('./MultiplayerEdgeGeometrySearch.generated.mjs')).toString());
for (const [parentFile, generated] of [
  ['./HardDeadlineFallbackV2.mjs', './HardEdgeGeometryFallback.generated.mjs'],
  ['./MultiplayerHardDeferredRootRollout.generated.mjs', './MultiplayerHardEdgeGeometryRollout.generated.mjs']
]) assert.equal(replace((await read(parentFile)).toString(), 'from "../../web前端/MultiplayerSearch.js"',
  'from "./MultiplayerEdgeGeometrySearch.generated.mjs"'), (await read(generated)).toString());
let runtime = (await read('./MultiplayerHardDeferredRootRuntime.generated.mjs')).toString();
for (const [before, after] of [
  ['./HardDeadlineFallbackV2.mjs', './HardEdgeGeometryFallback.generated.mjs'],
  ['./MultiplayerHardDeferredRootRollout.generated.mjs', './MultiplayerHardEdgeGeometryRollout.generated.mjs'],
  ['id: "multiplayer-hard-deferred-root-v1-experiment"', 'id: "multiplayer-hard-edge-geometry-v1-experiment"']
]) runtime = replace(runtime, before, after);
assert.equal(runtime, (await read('./MultiplayerHardEdgeGeometryRuntime.generated.mjs')).toString());
const prefix = '../../../docs/verification/multiplayer-20261022/';
const first = JSON.parse(await read(prefix + 'hard-edge-geometry-correctness-v1.json'));
const passed = JSON.parse(await read(prefix + 'hard-edge-geometry-correctness-v1-r2.json'));
assert.equal(first.status, 'FAIL_ISOLATED_EDGE_GEOMETRY'); assert.equal(first.rows.length, 0);
assert.equal(passed.status, 'PASS_ISOLATED_EDGE_GEOMETRY'); assert.equal(passed.error, null);
for (const receipt of [first, passed]) {
  assert.equal(receipt.manifestSha256, sha(manifestBytes));
  assert.deepEqual(receipt.sourceHashes, manifest.sourceHashes);
  assert.equal(receipt.sourceHashesUnchanged, true); assert.equal(receipt.workerTerminated, true);
  assert(receipt.elapsedMs < 45000);
}
const harness = (await read('./verify-hard-edge-geometry-v1.mjs')).toString();
assert.equal(sha(harness), passed.harnessSha256);
assert.equal(harness.split('...(f.settings ?? f.state)').length, 3);
assert.equal(sha(harness.replaceAll('...(f.settings ?? f.state)', '...f.settings')), first.harnessSha256);
await read('./benchmark-hard-edge-policy-v1.mjs');
const names = [];
for (const players of [3,4,5,6]) names.push(`p${players}-128-native-actions-ordered-state-and-all-features`,
  `p${players}-exceptions-restored-and-complete-superko-preserved`, `p${players}-live-occupancy-breakage-and-missing-root`);
names.push('changed-geometry-and-custom-methods-rejected');
for (const players of [3,4,5,6]) names.push(`p${players}-fixed-work-output-comparisons-and-terminal-area`);
assert.deepEqual(passed.rows.map(row => row.name), names);
for (const row of passed.rows) assert.equal(row.pass, true);
const replay = passed.rows.filter(row => row.name.includes('128-native'));
for (const row of replay) {
  assert(row.attacks > 0 && row.probes > 0 && row.hits > 0 && row.evictions > 0);
  assert.equal(row.calls, row.hits + row.misses); assert.equal(row.misses - row.evictions, 32);
}
const fixture = await read('../../../local_artifacts/multiplayer-20261022/latency/fixtures.json');
assert.equal(sha(fixture), passed.fixtureSha256); assert.equal(first.fixtureSha256, passed.fixtureSha256);
const positions = JSON.parse(fixture).filter(f => (f.state?.turnCount ?? f.actions?.length) === 128);
assert.equal(positions.length, 4); for (const f of positions) assert.equal(f.actions.length, 128);
const report = {
  schema: 'lifeline-hard-edge-geometry-independent-static-audit-v1',
  status: 'PASS_STATIC_DERIVATION_AND_CORRECTNESS_RECEIPT_AUDIT', auditedAt: new Date().toISOString(),
  command: [process.execPath, ...process.argv.slice(1)], auditorSha256: sha(await readFile(fileURLToPath(import.meta.url))),
  inputs, currentManifestSourcesChecked: Object.keys(manifest.sourceHashes).length,
  checks: ['Exact generated-source derivation', 'Only known Ultimate admission migration in live parent runtime',
    'Original failed receipt preserved', 'Verifier changed only the two fixture reconstruction expressions',
    'Success receipt input and harness hashes', 'Ordered complete 17-case coverage', 'Cache arithmetic', 'Frozen fixture identity'],
  observedCorrectness: { cases: passed.rows.length, nativeActions: positions.reduce((n,f) => n + f.actions.length, 0),
    featurePositions: replay.length * 3, policyCandidatesCompared: replay.reduce((n,r) => n + r.probes, 0),
    rootComparisons: passed.rows.reduce((n,r) => n + (r.comparisons ?? 0), 0), elapsedMs: passed.elapsedMs },
  reviewedPreconditions: ['Only freshly constructed private isolatedSearchEngine instances with immutable geometry are supported.',
    'positionKeys is mutable in GameEngine; arbitrary replacement/in-place mutation is outside this private-engine contract and is not fully detected by the guard.',
    'Live grid, explicit edges, connectivity, legality and complete Superko history are not cached.',
    'Direct policy throughput comparison uses the same native enumeration; runtime baseline-hard still names the older V1 adapter.'],
  limits: ['This auditor performs no gameplay, search, benchmark, browser or training execution.',
    'The 17-case result is independently audited existing execution evidence, not a second test run.',
    'No all-state correctness, speed, preserved playing strength, production integration or all-device one-second guarantee.']
};
for (const [path, hash] of Object.entries(inputs)) assert.equal(sha(await readFile(resolve(ROOT, path))), hash, 'Input drift during audit');
assert(process.argv[2], 'Fresh output path required');
await writeFile(resolve(process.argv[2]), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, sources: report.currentManifestSourcesChecked, correctness: report.observedCorrectness }));
