// Generate an isolated derived Rollout. The live/frozen original is never edited.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const input = new URL('../../web前端/MultiplayerRollout.js', import.meta.url);
const output = new URL('./MultiplayerLazyRolloutV1.generated.mjs', import.meta.url);
const manifest = new URL('./multiplayer-lazy-rollout-v1.manifest.json', import.meta.url);
const bytes = await readFile(input), expected = '645356436f1900c69837e867e702ee63c5ff04a8494d3069faa9508b4202d805';
assert.equal(sha(bytes), expected, 'Original Rollout changed; do not silently regenerate');
let source = bytes.toString().replaceAll('\r\n', '\n').replaceAll('from "./', 'from "../../web前端/');
const replace = (before, after) => {
  assert.equal(source.split(before).length, 2, `Expected exactly one insertion: ${before}`);
  source = source.replace(before, after);
};
replace('rootPriors = null, timeMs', 'rootPriors = null, rootPriorResolver = null, timeMs');
replace('fallbackMove, rootPriors, timeMs, minimumImprovement,', 'fallbackMove, rootPriors, rootPriorResolver, timeMs, minimumImprovement,');
replace('    const prior = point => this.rootPriors?.get(key(point)) ?? 0;',
`    let resolvedRootPriors = this.rootPriors;
    const prior = point => resolvedRootPriors?.get(key(point)) ?? 0;`);
replace('      stats.legalRoots = roots.length;\n      roots.sort(',
`      stats.legalRoots = roots.length;
      // This point is reached only after policyActions has collected ALL roots.
      // No incomplete root set can manufacture normalized model probabilities.
      if (this.rootPriorResolver) {
        const resolved = this.rootPriorResolver({ source, engine, roots, fallback });
        resolvedRootPriors = resolved.rootPriors;
        fallback = resolved.fallback;
      }
      roots.sort(`);
source = `// GENERATED ISOLATED LAZY ROOT-PRIOR EXPERIMENT; original SHA256 ${expected}.\n` + source;
await writeFile(output, source, { flag: 'wx' });
await writeFile(manifest, JSON.stringify({ schema: 'lifeline-lazy-rollout-derived-v1',
  original: { path: '../../web前端/MultiplayerRollout.js', sha256: expected },
  generated: { path: './MultiplayerLazyRolloutV1.generated.mjs', sha256: sha(source) },
  changes: ['Import relocation', 'Optional rootPriorResolver after complete root collection before prior sort',
    'Per-call resolved prior Map and exact normalized fallback restoration'],
  liveSourceChanged: false, teacherQualified: false, strengthVerified: false, productionPromoted: false,
  candidateOnly: true }, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: 'GENERATED_ISOLATED_LAZY_ROLLOUT', originalSha256: expected, generatedSha256: sha(source) }));
