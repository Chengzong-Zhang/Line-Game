import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = name => readFile(new URL(name, import.meta.url));
const replace = (text, from, to) => { assert.equal(text.split(from).length, 2, from); return text.replace(from, to); };
let source = (await read('./benchmark-hard-edge-policy-v1.mjs')).toString();
source = replace(source, './hard-edge-geometry-v1.manifest.json', './hard-probe-crawl-v1.manifest.json');
source = replace(source, "import('../../web前端/MultiplayerSearch.js'), import('./MultiplayerEdgeGeometrySearch.generated.mjs')",
  "import('./MultiplayerEdgeGeometrySearch.generated.mjs'), import('./MultiplayerProbeCrawlSearchV1.mjs')");
source = replace(source, 'lifeline-hard-edge-policy-throughput-v1', 'lifeline-hard-probe-crawl-throughput-v1');
const output = new URL('./benchmark-hard-probe-crawl-v1.generated.mjs', import.meta.url);
const old = await readFile(output).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
if (old) assert.equal(sha(old), sha(source)); else await writeFile(output, source, { flag: 'wx' });
console.log('Prepared Edge baseline versus Edge + per-enumeration crawl; unchanged fixed-work protocol.');
