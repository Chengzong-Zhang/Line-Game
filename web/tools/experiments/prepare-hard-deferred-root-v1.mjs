// Isolated equivalent-work optimization over the frozen Hard v2 candidate.
// This generator performs file I/O only; it does not execute an AI search.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = name => readFile(new URL(name, import.meta.url));
const put = async (name, value) => {
  const bytes = Buffer.from(value), old = await read(name).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
  if (old) assert.equal(sha(old), sha(bytes), `Preserve frozen experiment: ${name}`);
  else await writeFile(new URL(name, import.meta.url), bytes, { flag: 'wx' });
};
const replace = (text, from, to) => {
  assert.equal(text.split(from).length, 2, `Expected one original source marker: ${from}`);
  return text.replace(from, to);
};
const parentBytes = await read('./hard-heuristic-anytime-v2.manifest.json'), parent = JSON.parse(parentBytes);
for (const [name, hash] of Object.entries(parent.sourceHashes)) assert.equal(sha(await read(name)), hash, name);
let rollout = (await read('./MultiplayerHardHeuristicRolloutV2.generated.mjs')).toString('utf8');
rollout = replace(rollout,
  'if (completeLinearRanking) {\n          for (let index = fallback.length;',
  '// The isolated adapter enables native-on-use only for the complete ranking\n' +
  '        // it has just obtained from native legal probes on this same state.\n' +
  '        // Returned fallback moves retain the independent checks above. Every\n' +
  '        // evaluated root still goes through native playMove with Superko.\n' +
  '        if (completeLinearRanking && !this.nativeOnUseRootValidation) {\n          for (let index = fallback.length;');
await put('./MultiplayerHardDeferredRootRollout.generated.mjs', rollout);
let adapter = (await read('./MultiplayerHardHeuristicRuntimeV2.generated.mjs')).toString('utf8');
adapter = replace(adapter, './MultiplayerHardHeuristicRolloutV2.generated.mjs', './MultiplayerHardDeferredRootRollout.generated.mjs');
adapter = replace(adapter, 'search.absoluteDeadline = deadline;',
  'search.absoluteDeadline = deadline;\n' +
  '        // This closure owns the complete result from this call; no external\n' +
  '        // policy or cached result can select the optimized validation path.\n' +
  '        search.nativeOnUseRootValidation = !fallback.searchV4 && fallback.lastSearch.baselineComplete;');
adapter = replace(adapter, 'id: "multiplayer-hard-heuristic-deadline-v2-experiment",',
  'id: "multiplayer-hard-deferred-root-v1-experiment",');
await put('./MultiplayerHardDeferredRootRuntime.generated.mjs', adapter);
const sourceHashes = { ...parent.sourceHashes, './hard-heuristic-anytime-v2.manifest.json': sha(parentBytes) };
for (const name of ['./prepare-hard-deferred-root-v1.mjs', './MultiplayerHardDeferredRootRollout.generated.mjs',
  './MultiplayerHardDeferredRootRuntime.generated.mjs']) sourceHashes[name] = sha(await read(name));
await put('./hard-deferred-root-v1.manifest.json', JSON.stringify({
  schema: 'lifeline-hard-deferred-root-experiment-v1', status: 'PREPARED_NOT_RUN',
  predecessorManifestSha256: sha(parentBytes), sourceHashes, productionEdited: false,
  settings: { timeMs: 650, rolloutPlies: [12,24], candidateCap: null, rootOrderChanged: false,
    fallbackNativeRevalidation: 'all returned fallback moves', evaluatedRoots: 'native playMove including complete Superko',
    optimizedScope: 'complete linear ranking produced synchronously by HardDeadlineFallbackV2 in this call only' },
  limits: ['No correctness, latency, strength or integration result yet.',
    'Retains all legal roots, response policies, horizons, evaluation and publication rules.',
    'Time-limited decisions may differ because more work fits; same-work equality requires verification.',
    'Direct use of the experimental class flag with arbitrary injected rankings is unsupported.']
}, null, 2) + '\n');
console.log(JSON.stringify({ status: 'PREPARED_NOT_RUN', sources: Object.keys(sourceHashes).length }));
