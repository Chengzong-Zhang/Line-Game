import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = name => readFile(new URL(name, import.meta.url));
const put = async (name, text) => {
  const bytes = Buffer.from(text), old = await read(name).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
  if (old) assert.equal(sha(old), sha(bytes), `Preserve ${name}`);
  else await writeFile(new URL(name, import.meta.url), bytes, { flag: 'wx' });
};
const replace = (text, from, to) => { assert.equal(text.split(from).length, 2, from); return text.replace(from, to); };
const parentBytes = await read('./hard-edge-geometry-v1.manifest.json'), parent = JSON.parse(parentBytes);
for (const [name, hash] of Object.entries(parent.sourceHashes)) assert.equal(sha(await read(name)), hash, name);
for (const [from, to] of [
  ['./HardEdgeGeometryFallback.generated.mjs', './HardProbeCrawlFallbackV1.generated.mjs'],
  ['./MultiplayerHardEdgeGeometryRollout.generated.mjs', './MultiplayerHardProbeCrawlRolloutV1.generated.mjs'],
]) await put(to, replace((await read(from)).toString(), './MultiplayerEdgeGeometrySearch.generated.mjs', './MultiplayerProbeCrawlSearchV1.mjs'));
let runtime = (await read('./MultiplayerHardEdgeGeometryRuntime.generated.mjs')).toString();
runtime = replace(runtime, './HardEdgeGeometryFallback.generated.mjs', './HardProbeCrawlFallbackV1.generated.mjs');
runtime = replace(runtime, './MultiplayerHardEdgeGeometryRollout.generated.mjs', './MultiplayerHardProbeCrawlRolloutV1.generated.mjs');
runtime = replace(runtime, 'multiplayer-hard-edge-geometry-v1-experiment', 'multiplayer-hard-probe-crawl-v1-experiment');
await put('./MultiplayerHardProbeCrawlRuntimeV1.generated.mjs', runtime);
let verifier = (await read('./verify-hard-edge-geometry-v1.mjs')).toString();
verifier = verifier.replaceAll('./hard-edge-geometry-v1.manifest.json', './hard-probe-crawl-v1.manifest.json')
  .replaceAll('./MultiplayerEdgeGeometrySearch.generated.mjs', './MultiplayerProbeCrawlSearchV1.mjs')
  .replaceAll('./MultiplayerHardEdgeGeometryRollout.generated.mjs', './MultiplayerHardProbeCrawlRolloutV1.generated.mjs')
  .replaceAll('lifeline-hard-edge-geometry-correctness-v1', 'lifeline-hard-probe-crawl-correctness-v1')
  .replaceAll('ISOLATED_EDGE_GEOMETRY', 'ISOLATED_PROBE_CRAWL');
await put('./verify-hard-probe-crawl-v1.generated.mjs', verifier);
const sourceHashes = { ...parent.sourceHashes, './hard-edge-geometry-v1.manifest.json': sha(parentBytes) };
for (const name of ['./NativeProbeCrawlV1.mjs', './MultiplayerProbeCrawlSearchV1.mjs',
  './prepare-hard-probe-crawl-v1.mjs', './HardProbeCrawlFallbackV1.generated.mjs',
  './MultiplayerHardProbeCrawlRolloutV1.generated.mjs', './MultiplayerHardProbeCrawlRuntimeV1.generated.mjs',
  './verify-hard-probe-crawl-v1.generated.mjs']) sourceHashes[name] = sha(await read(name));
await put('./hard-probe-crawl-v1.manifest.json', JSON.stringify({ schema: 'lifeline-hard-probe-crawl-v1',
  status: 'PREPARED_NOT_RUN', parentManifestSha256: sha(parentBytes), sourceHashes,
  settings: parent.settings, scope: 'Per-enumeration baseline ray dependencies; native undo-map invalidation; no cached legality or policy scores.',
  limits: ['Private isolated engines only; original native crawl outside a move probe.',
    'No correctness, performance, strength, browser or application integration claim from preparation.'] }, null, 2) + '\n');
console.log(JSON.stringify({ status: 'PREPARED_NOT_RUN', sources: Object.keys(sourceHashes).length }));
