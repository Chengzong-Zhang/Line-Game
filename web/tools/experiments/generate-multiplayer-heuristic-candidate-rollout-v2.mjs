// Source-only derivation. This does not execute either search algorithm.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ORIGINAL_SHA256 = 'f7208dcd794f684b80c8ffb2d8d6a5a1e06fda5a3a1a4ebf090b19dd8b9db5c7';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export function deriveHeuristicCandidateRollout(bytes) {
  assert.equal(sha(bytes), ORIGINAL_SHA256, 'Original Hard rollout changed; do not silently regenerate');
  let source = bytes.toString().replaceAll('\r\n', '\n').replaceAll('from "./', 'from "../../web前端/');
  const replace = (before, after) => {
    assert.equal(source.split(before).length, 2, `Expected exactly one insertion: ${before}`);
    source = source.replace(before, after);
  };
  replace('rootPriors = null, timeMs', 'rootPriors = null, rootPriorResolver = null, timeMs');
  replace('fallbackMove, rootPriors, timeMs, minimumImprovement,',
    'fallbackMove, rootPriors, rootPriorResolver, timeMs, minimumImprovement,');
  replace('    const prior = point => this.rootPriors?.get(key(point)) ?? 0;',
    '    let resolvedRootPriors = this.rootPriors;\n    const prior = point => resolvedRootPriors?.get(key(point)) ?? 0;');
  replace('      stats.legalRoots = roots.length;\n      roots.sort(',
    `      stats.legalRoots = roots.length;
      // Resolve only the completely collected native-legal root set.
      if (this.rootPriorResolver) {
        const resolved = this.rootPriorResolver({ source, engine, roots, fallback });
        resolvedRootPriors = resolved.rootPriors;
        fallback = resolved.fallback;
      }
      roots.sort(`);
  return `// GENERATED ISOLATED HEURISTIC CANDIDATE; original SHA256 ${ORIGINAL_SHA256}.\n` + source;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const source = deriveHeuristicCandidateRollout(await readFile(new URL('../../web前端/MultiplayerHardRollout.js', import.meta.url)));
  await writeFile(new URL('./MultiplayerHeuristicCandidateRolloutV2.mjs', import.meta.url), source, { flag: 'wx' });
  await writeFile(new URL('./multiplayer-heuristic-candidate-rollout-v2.manifest.json', import.meta.url), JSON.stringify({
    schema: 'lifeline-heuristic-candidate-derived-rollout-v2',
    original: { path: '../../web前端/MultiplayerHardRollout.js', sha256: ORIGINAL_SHA256 },
    generated: { path: './MultiplayerHeuristicCandidateRolloutV2.mjs', sha256: sha(source) },
    changes: ['Import relocation', 'Optional rootPriorResolver after complete root collection before prior sort',
      'Per-call resolved prior Map and exact normalized fallback restoration'],
    liveSourceChanged: false, teacherQualified: false, strengthVerified: false, productionPromoted: false, candidateOnly: true,
  }, null, 2) + '\n', { flag: 'wx' });
}
