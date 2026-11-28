import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = x => createHash('sha256').update(x).digest('hex');
const read = name => readFile(new URL(name, import.meta.url));
const put = async (name, text) => {
  const old = await read(name).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
  if (old) assert.equal(sha(old), sha(text), `Preserve ${name}`);
  else await writeFile(new URL(name, import.meta.url), text, { flag: 'wx' });
};
const replace = (text, from, to) => { assert.equal(text.split(from).length, 2, from); return text.replace(from, to); };
const parentBytes = await read('./hard-edge-geometry-v1.manifest.json'), parent = JSON.parse(parentBytes);
for (const [name, hash] of Object.entries(parent.sourceHashes)) assert.equal(sha(await read(name)), hash, name);
let rollout = (await read('./MultiplayerHardEdgeGeometryRollout.generated.mjs')).toString();
rollout = replace(rollout, './MultiplayerEdgeGeometrySearch.generated.mjs', './MultiplayerSettledCrawlSearchV1.mjs');
await put('./MultiplayerHardSettledCrawlRolloutV1.generated.mjs', rollout);
let verifier = (await read('./verify-hard-edge-geometry-v1.mjs')).toString()
  .replaceAll('./hard-edge-geometry-v1.manifest.json', './hard-settled-crawl-v1.manifest.json')
  .replaceAll('./MultiplayerEdgeGeometrySearch.generated.mjs', './MultiplayerSettledCrawlSearchV1.mjs')
  .replaceAll('./MultiplayerHardEdgeGeometryRollout.generated.mjs', './MultiplayerHardSettledCrawlRolloutV1.generated.mjs')
  .replaceAll('lifeline-hard-edge-geometry-correctness-v1', 'lifeline-hard-settled-crawl-correctness-v1')
  .replaceAll('ISOLATED_EDGE_GEOMETRY', 'ISOLATED_SETTLED_CRAWL');
await put('./verify-hard-settled-crawl-v1.generated.mjs', verifier);
let benchmark = (await read('./benchmark-hard-edge-policy-v1.mjs')).toString();
benchmark = replace(benchmark, './hard-edge-geometry-v1.manifest.json', './hard-settled-crawl-v1.manifest.json');
benchmark = replace(benchmark, "import('../../web前端/MultiplayerSearch.js'), import('./MultiplayerEdgeGeometrySearch.generated.mjs')",
  "import('./MultiplayerEdgeGeometrySearch.generated.mjs'), import('./MultiplayerSettledCrawlSearchV1.mjs')");
benchmark = replace(benchmark, 'lifeline-hard-edge-policy-throughput-v1', 'lifeline-hard-settled-crawl-throughput-v1');
await put('./benchmark-hard-settled-crawl-v1.generated.mjs', benchmark);
const sourceHashes = { ...parent.sourceHashes, './hard-edge-geometry-v1.manifest.json': sha(parentBytes) };
for (const name of ['./NativeSettledCrawlV1.mjs', './MultiplayerSettledCrawlSearchV1.mjs',
  './prepare-hard-settled-crawl-v1.mjs', './MultiplayerHardSettledCrawlRolloutV1.generated.mjs',
  './verify-hard-settled-crawl-v1.generated.mjs', './benchmark-hard-settled-crawl-v1.generated.mjs']) sourceHashes[name] = sha(await read(name));
await put('./hard-settled-crawl-v1.manifest.json', JSON.stringify({ schema: 'lifeline-hard-settled-crawl-v1',
  status: 'PREPARED_NOT_RUN', parentManifestSha256: sha(parentBytes), sourceHashes,
  settings: parent.settings, scope: 'Prove baseline nearest own-node edges present; skip only redundant actor crawl for nonattack native probes.',
  limits: ['One isolated enumeration only; attack and unsettled baseline use native crawl.',
    'No correctness, performance, strength or application integration claim from preparation.'] }, null, 2) + '\n');
console.log(JSON.stringify({ status: 'PREPARED_NOT_RUN', sources: Object.keys(sourceHashes).length }));
