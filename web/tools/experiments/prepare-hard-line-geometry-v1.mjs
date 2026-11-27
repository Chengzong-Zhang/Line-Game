// File preparation only; no search or training. Never changes frozen parents.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = name => readFile(new URL(name, import.meta.url));
const put = async (name, content) => {
  const bytes = Buffer.from(content), old = await read(name).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
  if (old) assert.equal(sha(old), sha(bytes), `Preserve prepared bytes: ${name}`);
  else await writeFile(new URL(name, import.meta.url), bytes, { flag: 'wx' });
};
const replace = (source, from, to) => {
  assert.equal(source.split(from).length, 2, `Unique source segment required: ${from}`);
  return source.replace(from, to);
};
const parentBytes = await read('./hard-deferred-root-v1.manifest.json'), parent = JSON.parse(parentBytes);
for (const [name, hash] of Object.entries(parent.sourceHashes)) assert.equal(sha(await read(name)), hash, name);
let search = (await read('../../web前端/MultiplayerSearch.js')).toString().replaceAll('from "./', 'from "../../web前端/');
search = 'import { installSearchLineGeometryCache } from "./SearchLineGeometryCacheV1.mjs";\n' + search;
search = replace(search, '  return engine;\n}', '  installSearchLineGeometryCache(engine);\n  return engine;\n}');
await put('./MultiplayerLineGeometrySearch.generated.mjs', search);
let fallback = (await read('./HardDeadlineFallbackV2.mjs')).toString();
fallback = replace(fallback, 'from "../../web前端/MultiplayerSearch.js"', 'from "./MultiplayerLineGeometrySearch.generated.mjs"');
await put('./HardLineGeometryFallback.generated.mjs', fallback);
let rollout = (await read('./MultiplayerHardDeferredRootRollout.generated.mjs')).toString();
rollout = replace(rollout, 'from "../../web前端/MultiplayerSearch.js"', 'from "./MultiplayerLineGeometrySearch.generated.mjs"');
await put('./MultiplayerHardLineGeometryRollout.generated.mjs', rollout);
let runtime = (await read('./MultiplayerHardDeferredRootRuntime.generated.mjs')).toString();
runtime = replace(runtime, './MultiplayerHardDeferredRootRollout.generated.mjs', './MultiplayerHardLineGeometryRollout.generated.mjs');
runtime = replace(runtime, './HardDeadlineFallbackV2.mjs', './HardLineGeometryFallback.generated.mjs');
runtime = replace(runtime, 'id: "multiplayer-hard-deferred-root-v1-experiment"', 'id: "multiplayer-hard-line-geometry-v1-experiment"');
await put('./MultiplayerHardLineGeometryRuntime.generated.mjs', runtime);
const sourceHashes = { ...parent.sourceHashes, './hard-deferred-root-v1.manifest.json': sha(parentBytes) };
for (const name of ['./SearchLineGeometryCacheV1.mjs', './prepare-hard-line-geometry-v1.mjs',
  './MultiplayerLineGeometrySearch.generated.mjs', './HardLineGeometryFallback.generated.mjs',
  './MultiplayerHardLineGeometryRollout.generated.mjs', './MultiplayerHardLineGeometryRuntime.generated.mjs']) sourceHashes[name] = sha(await read(name));
await put('./hard-line-geometry-v1.manifest.json', JSON.stringify({ schema: 'lifeline-hard-line-geometry-v1',
  status: 'PREPARED_NOT_RUN', parentManifestSha256: sha(parentBytes), sourceHashes,
  scope: 'Only cache immutable native getLinePoints coordinates inside private search engines; maximum 2048 entries per engine.',
  settings: { timeMs: 650, rolloutPlies: [12,24], candidateCap: null, rootOrderChanged: false, geometryOnly: true },
  limits: ['No legality, physical board, logical edges, current actor or Superko history is cached.',
    'Same-work equivalence and real timing are not established by file preparation.', 'No production integration or strength claim.'] }, null, 2) + '\n');
console.log(JSON.stringify({ status: 'PREPARED_NOT_RUN', sourceCount: Object.keys(sourceHashes).length }));
