// Derive the existing bounded whole-decision harness, preserving its pool,
// deadlines, topN, alternating order, legality checks and incremental receipts.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = x => createHash('sha256').update(x).digest('hex');
const original = await readFile(new URL('./benchmark-hard-line-geometry-v1.mjs', import.meta.url));
let source = original.toString();
const replace = (from, to) => { assert.equal(source.split(from).length, 2, from); source = source.replace(from, to); };
replace("'./hard-line-geometry-v1.manifest.json'", "'./hard-edge-geometry-v1.manifest.json'");
replace("import('./MultiplayerHardLineGeometryRuntime.generated.mjs')", "import('./MultiplayerHardEdgeGeometryRuntime.generated.mjs')");
replace('node benchmark-hard-line-geometry-v1.mjs', 'node benchmark-hard-edge-geometry-v1.mjs');
replace("'lifeline-hard-line-geometry-bounded-latency-v1'", "'lifeline-hard-edge-geometry-bounded-latency-v1'");
replace("'frozen deferred-root Hard versus exact line-geometry cache candidate'", "'frozen deferred-root Hard versus exact edge geometry and live connectivity candidate'");
source = source.replace(/predecessorHarnessSha256: '[a-f0-9]{64}'/, `predecessorHarnessSha256: '${sha(original)}'`);
const target = new URL('./benchmark-hard-edge-geometry-v1.mjs', import.meta.url);
const previous = await readFile(target).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
if (previous) assert.equal(sha(previous), sha(source), 'Preserve prepared benchmark');
else await writeFile(target, source, { flag: 'wx' });
console.log(JSON.stringify({ status: 'PREPARED_NOT_RUN', sha256: sha(source), predecessorSha256: sha(original) }));
