// Pure source derivation. Importing this module does not run a game or write.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ORIGINALS = Object.freeze({
  search: 'e6b9b85a74436ecb04978c88c6a7081f9677e50d0d39187c1054963dc1331891',
  rollout: 'f7208dcd794f684b80c8ffb2d8d6a5a1e06fda5a3a1a4ebf090b19dd8b9db5c7',
  fallback: 'e925d9e3d5427e952793bbf4ade101c0cabd5d9cf24d0b64e85e2dedc03eccea',
  runtime: 'a8fdbd6038a5a0c9782b3d91f792f302796d13ccf24353a2b4eff2803a5d4322',
});
export const ENTRIES = Object.freeze([
  ['search', '../../web前端/MultiplayerSearch.js', './MultiplayerMetricsLoopSearchV1.generated.mjs'],
  ['rollout', '../../web前端/MultiplayerHardRollout.js', './MultiplayerMetricsLoopHardRolloutV1.generated.mjs'],
  ['fallback', '../../web前端/MultiplayerHardFallback.js', './MultiplayerMetricsLoopHardFallbackV1.generated.mjs'],
  ['runtime', '../../web前端/MultiplayerHardRuntime.js', './MultiplayerMetricsLoopHardRuntimeV1.generated.mjs'],
]);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export function moveFeatureSource(text) {
  const start = text.indexOf('export function multiplayerMoveFeatures(');
  const end = text.indexOf('\n// No history set is copied', start);
  assert(start >= 0 && end > start, 'Missing original feature-function boundaries');
  return text.slice(start, end);
}
export function deriveMetricsLoop(kind, bytes) {
  assert.equal(sha(bytes), ORIGINALS[kind], 'Original source changed; do not silently regenerate');
  let source = bytes.toString(); // Preserve original line endings and feature bytes.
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
    const originalMetrics = source.slice(start, end);
    replace(originalMetrics, 'export function multiplayerMetrics(engine) {\n  return multiplayerMetricsLoopV1(engine);\n}\n');
    source = 'import { multiplayerMetricsLoopV1 } from "./MultiplayerMetricsLoopV1.mjs";\n' + source;
    assert.equal(moveFeatureSource(source), originalFeatures, '16-feature formula changed');
  } else if (kind === 'rollout' || kind === 'fallback') {
    source = source.replaceAll('from "./', 'from "../../web前端/');
    replace('from "../../web前端/MultiplayerSearch.js"', 'from "./MultiplayerMetricsLoopSearchV1.generated.mjs"');
  } else if (kind === 'runtime') {
    replace('from "./MultiplayerHardRollout.js?v=20261023-hard2"', 'from "./MultiplayerMetricsLoopHardRolloutV1.generated.mjs"');
    replace('from "./MultiplayerHardFallback.js?v=20261023-hard2"', 'from "./MultiplayerMetricsLoopHardFallbackV1.generated.mjs"');
  } else throw new Error('Unknown metrics-loop derivation');
  return `// GENERATED ISOLATED METRICS LOOP ${kind.toUpperCase()}; original SHA256 ${ORIGINALS[kind]}.\n` + source;
}
export async function createMetricsLoopManifest() {
  const files = [];
  for (const [kind, input, output] of ENTRIES) {
    const bytes = await readFile(new URL(input, import.meta.url));
    const expected = deriveMetricsLoop(kind, bytes), actual = await readFile(new URL(output, import.meta.url));
    assert.equal(actual.toString(), expected, 'Generated source differs from exact derivation');
    files.push({ kind, original: { path: input, sha256: ORIGINALS[kind] }, generated: { path: output, sha256: sha(actual) } });
  }
  return {
    schema: 'lifeline-metrics-loop-derived-v1', algorithm: 'exact-local-metrics-loop-v1',
    files, helper: { path: './MultiplayerMetricsLoopV1.mjs', sha256: sha(await readFile(new URL('./MultiplayerMetricsLoopV1.mjs', import.meta.url))) },
    generator: { path: './generate-metrics-loop-v1.mjs', sha256: sha(await readFile(new URL(import.meta.url))) },
    featureSourceSha256: sha(moveFeatureSource((await readFile(new URL(ENTRIES[0][1], import.meta.url))).toString())),
    changes: ['Search replaces only multiplayerMetrics body and relocates imports; 16-feature function bytes unchanged',
      'Hard Rollout, Fallback and Runtime change imports only; all exported names and search behavior are retained',
      'Single-call local references, fused owner scan and plain loops; engine state accessor and exact Map keys retained',
      'Fresh owner/seen/queue per call; no cross-state cache, scratch pool, learned ordering or pruning'],
    correctnessVerified: false, performanceVerified: false, productionPromoted: false, candidateOnly: true,
  };
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  for (const [kind, input, output] of ENTRIES) {
    const source = deriveMetricsLoop(kind, await readFile(new URL(input, import.meta.url)));
    await writeFile(new URL(output, import.meta.url), source, { flag: 'wx' });
  }
  await writeFile(new URL('./metrics-loop-v1.manifest.json', import.meta.url), JSON.stringify(await createMetricsLoopManifest(), null, 2) + '\n', { flag: 'wx' });
}
