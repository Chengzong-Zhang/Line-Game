// Source-only derivation for the dual-rule baseline. No game modules are imported.
// Importing this module neither executes a game nor writes generated artifacts.
import assert from 'node:assert/strict';
import { readFile, writeFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, relative, dirname, isAbsolute, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const MANIFEST = 'web/tools/experiments/metrics-loop-v2.manifest.json';
const INPUT_FIXTURE = Object.freeze({ path: 'local_artifacts/multiplayer-20261022/latency/fixtures.json',
  sha256: '9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e' });
const V1_HELPER = 'web/tools/experiments/MultiplayerMetricsLoopV1.mjs';
const V1_HELPER_SHA = 'd176d2de086ea758f2902552b02745dff66c6cb7a3b87f89c2742f1e26c54c3c';

// Bound once after the dual-rule source owner confirmed the metadata edits.
// Subsequent source changes require a new derivation, never silent rebinding.
export const ORIGINALS = Object.freeze({
  search: 'de2b68377c3297e046d97417c94d4d0df9b5c72d75c32762fc08f9bd6a88108f',
  rollout: '3cdeeb39220041125038fcfe7c279740d14f84e1b563dd42416d3df121692c31',
  fallback: '0df510a7455f94c64d1d77db61b0acc31e14fefea661e83b2eb1c3e47e46a753',
  runtime: '252452374945f9dcbb963a8201b83b163dbb8f8218542704aa20541c93f03c43',
});
export const ENTRIES = Object.freeze([
  ['search', '../../web前端/MultiplayerSearch.js', './MultiplayerMetricsLoopSearchV2.generated.mjs'],
  ['rollout', '../../web前端/MultiplayerHardRollout.js', './MultiplayerMetricsLoopHardRolloutV2.generated.mjs'],
  ['fallback', '../../web前端/MultiplayerHardFallback.js', './MultiplayerMetricsLoopHardFallbackV2.generated.mjs'],
  ['runtime', '../../web前端/MultiplayerHardRuntime.js', './MultiplayerMetricsLoopHardRuntimeV2.generated.mjs'],
]);
const EXPLICIT_CLOSURE = Object.freeze([
  'web/tools/experiments/generate-metrics-loop-v2.mjs',
  'web/tools/experiments/MultiplayerMetricsLoopV2.mjs',
  V1_HELPER,
  'web/tools/experiments/metrics-loop-v2-verification-common.mjs',
  'web/tools/experiments/prepare-metrics-loop-v2-fixtures.mjs',
  'web/tools/experiments/verify-metrics-loop-v2.mjs',
  'web/tools/experiments/benchmark-metrics-loop-v2.mjs',
  'docs/verification/multiplayer-20261022/metrics-loop-v2-verification-protocol.md',
  'web/web前端/assets/research-ai/three-player-policy-v1.json',
  'web/web前端/assets/research-ai/three-player-search-v4-round12.json',
  'web/web前端/assets/research-ai/hex-player-policy-v1.json',
]);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const repositoryPath = absolute => {
  const name = relative(ROOT, absolute);
  assert(name && !isAbsolute(name) && name !== '..' && !name.startsWith('..' + sep), 'Source escaped repository');
  return name.split(sep).join('/');
};

export function moveFeatureSource(text) {
  const start = text.indexOf('export function multiplayerMoveFeatures(');
  const end = text.indexOf('\n// No history set is copied', start);
  assert(start >= 0 && end > start, 'Missing original feature-function boundaries');
  return text.slice(start, end);
}

export function deriveMetricsLoop(kind, bytes) {
  assert(/^[a-f0-9]{64}$/.test(ORIGINALS[kind] ?? ''), 'V2 originals are not yet bound');
  assert.equal(sha(bytes), ORIGINALS[kind], 'V2 original source changed; do not silently regenerate');
  let source = bytes.toString(); // Preserve all unchanged source and feature bytes.
  const replace = (before, after) => {
    assert.equal(source.split(before).length, 2, `Ambiguous source insertion ${before}`);
    source = source.replace(before, after);
  };
  if (kind === 'search') {
    const originalFeatures = moveFeatureSource(source);
    source = source.replaceAll('from "./', 'from "../../web前端/');
    const start = source.indexOf('export function multiplayerMetrics(engine) {');
    const end = source.indexOf('\nexport function multiplayerMoveFeatures(', start);
    assert(start >= 0 && end > start, 'Missing original metric-function boundaries');
    replace(source.slice(start, end), 'export function multiplayerMetrics(engine) {\n  return multiplayerMetricsLoopV2(engine);\n}\n');
    source = 'import { multiplayerMetricsLoopV2 } from "./MultiplayerMetricsLoopV2.mjs";\n' + source;
    assert.equal(moveFeatureSource(source), originalFeatures, '16-feature formula changed');
  } else if (kind === 'rollout' || kind === 'fallback') {
    source = source.replaceAll('from "./', 'from "../../web前端/');
    replace('from "../../web前端/MultiplayerSearch.js"', 'from "./MultiplayerMetricsLoopSearchV2.generated.mjs"');
  } else if (kind === 'runtime') {
    replace('from "./MultiplayerHardRollout.js?v=20261023-hard2"', 'from "./MultiplayerMetricsLoopHardRolloutV2.generated.mjs"');
    replace('from "./MultiplayerHardFallback.js?v=20261023-hard2"', 'from "./MultiplayerMetricsLoopHardFallbackV2.generated.mjs"');
  } else throw new Error('Unknown metrics-loop derivation');
  return `// GENERATED ISOLATED METRICS LOOP V2 ${kind.toUpperCase()}; original SHA256 ${ORIGINALS[kind]}.\n` + source;
}

async function closureHashes() {
  const pending = EXPLICIT_CLOSURE.map(name => resolve(ROOT, name));
  for (const [, input, output] of ENTRIES) pending.push(fileURLToPath(new URL(input, import.meta.url)), fileURLToPath(new URL(output, import.meta.url)));
  const result = {};
  // Current static declarations start a line and dynamic imports use literals.
  // Do not scan arbitrary `from` text: this generator's replacement strings
  // deliberately contain relocated import statements that are not dependencies.
  const patterns = [
    /^[ \t]*import\s+(?:[^;'"`]*?\bfrom\s*)?['"](\.[^'"]+)['"]/gm,
    /^[ \t]*export\s+(?:\*|\{[^}]*\})\s+from\s*['"](\.[^'"]+)['"]/gm,
    /\bimport\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g,
  ];
  while (pending.length) {
    const path = pending.pop(), name = repositoryPath(path);
    assert.notEqual(name, MANIFEST, 'Manifest must not occur in its own closure');
    if (Object.hasOwn(result, name)) continue;
    const bytes = await readFile(path); result[name] = sha(bytes);
    if (!/\.(?:mjs|js)$/.test(name)) continue;
    for (const pattern of patterns) for (const match of bytes.toString('utf8').matchAll(pattern)) {
        const imported = match[1].split(/[?#]/)[0];
        pending.push(resolve(dirname(path), imported));
      }
  }
  return Object.fromEntries(Object.entries(result).sort(([left], [right]) => left.localeCompare(right, 'en')));
}

export async function createMetricsLoopManifest() {
  assert.equal(sha(await readFile(resolve(ROOT, INPUT_FIXTURE.path))), INPUT_FIXTURE.sha256, 'Frozen input fixture changed');
  const previousHelper = await readFile(resolve(ROOT, V1_HELPER));
  assert.equal(sha(previousHelper), V1_HELPER_SHA, 'Preserved V1 helper changed');
  const helper = await readFile(new URL('./MultiplayerMetricsLoopV2.mjs', import.meta.url));
  assert.equal(helper.toString(), previousHelper.toString().replaceAll('multiplayerMetricsLoopV1', 'multiplayerMetricsLoopV2'),
    'V2 helper must preserve the V1 local-loop implementation');
  const files = [];
  for (const [kind, input, output] of ENTRIES) {
    const bytes = await readFile(new URL(input, import.meta.url));
    const expected = deriveMetricsLoop(kind, bytes), actual = await readFile(new URL(output, import.meta.url));
    assert.equal(actual.toString(), expected, 'Generated V2 source differs from exact derivation');
    files.push({ kind, original: { path: input, sha256: ORIGINALS[kind] }, generated: { path: output, sha256: sha(actual) } });
  }
  return {
    schema: 'lifeline-metrics-loop-derived-v2', algorithm: 'exact-local-metrics-loop-v2',
    rulesVersions: ['territory-v2', 'territory-v3'],
    inputFixture: INPUT_FIXTURE,
    files,
    helper: { path: './MultiplayerMetricsLoopV2.mjs', sha256: sha(helper) },
    preservedHelper: { path: './MultiplayerMetricsLoopV1.mjs', sha256: V1_HELPER_SHA, change: 'export name only' },
    generator: { path: './generate-metrics-loop-v2.mjs', sha256: sha(await readFile(new URL(import.meta.url))) },
    featureSourceSha256: sha(moveFeatureSource((await readFile(new URL(ENTRIES[0][1], import.meta.url))).toString())),
    closureHashes: await closureHashes(),
    changes: [
      'Independent V2 derivation from the final dual-rule source snapshot; V1 artifacts and failed starts remain unchanged',
      'Search replaces only multiplayerMetrics body and relocates imports; 16-feature function bytes unchanged',
      'Hard Rollout, Fallback and Runtime change imports only; all scoring, rule guards, metadata and search behavior are retained',
      'Single-call local references, fused owner scan and plain loops; engine state accessor and exact Map keys retained',
      'Fresh owner/seen/queue per call; no cross-state cache, scratch pool, learned ordering or pruning',
    ],
    correctnessVerified: false, performanceVerified: false, productionPromoted: false, candidateOnly: true,
  };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const outputs = [];
  for (const [kind, input, output] of ENTRIES) {
    outputs.push([new URL(output, import.meta.url), deriveMetricsLoop(kind, await readFile(new URL(input, import.meta.url)))]);
  }
  for (const url of [...outputs.map(([url]) => url), new URL('./metrics-loop-v2.manifest.json', import.meta.url)]) {
    await assert.rejects(access(url), error => error.code === 'ENOENT', 'Fresh V2 output paths required');
  }
  for (const [url, source] of outputs) await writeFile(url, source, { flag: 'wx' });
  await writeFile(new URL('./metrics-loop-v2.manifest.json', import.meta.url), JSON.stringify(await createMetricsLoopManifest(), null, 2) + '\n', { flag: 'wx' });
}
