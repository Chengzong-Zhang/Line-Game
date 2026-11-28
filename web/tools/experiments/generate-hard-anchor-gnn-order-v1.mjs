// Source-only derivation of the current Hard runtime and rollout. No search runs.
import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
export const ORIGINALS=Object.freeze({rollout:'f7208dcd794f684b80c8ffb2d8d6a5a1e06fda5a3a1a4ebf090b19dd8b9db5c7',
  runtime:'a8fdbd6038a5a0c9782b3d91f792f302796d13ccf24353a2b4eff2803a5d4322'});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function deriveHardAnchorOrder(kind,bytes){
  assert.equal(sha(bytes),ORIGINALS[kind],'Hard source changed; do not silently regenerate');
  let source=bytes.toString().replaceAll('\r\n','\n');
  const replace=(before,after)=>{assert.equal(source.split(before).length,2,`Ambiguous source insertion ${before}`);source=source.replace(before,after);};
  if(kind==='rollout'){
    source=source.replaceAll('from "./','from "../../web前端/');
    replace('rootPriors = null, timeMs','rootPriors = null, rootOrderResolver = null, timeMs');
    replace('fallbackMove, rootPriors, timeMs, minimumImprovement,','fallbackMove, rootPriors, rootOrderResolver, timeMs, minimumImprovement,');
    replace('      roots.sort((a, b) => prior(b.point) - prior(a.point) || b.baseScore - a.baseScore || order(a, b));',
`      // The optional map affects visitation only. Published priors, ties,
      // fallback, all legal roots, response scoring and thresholds stay Hard.
      const rootOrderScores = this.rootOrderResolver?.({ source, engine, roots, fallback, check }) ?? null;
      if (rootOrderScores !== null) {
        if (!(rootOrderScores instanceof Map) || rootOrderScores.size !== roots.filter(move => move.point !== null).length
          || roots.some(move => move.point !== null && !Number.isFinite(rootOrderScores.get(key(move.point)))))
          throw new Error("Invalid complete root-order map");
        roots.sort((a, b) => a.point === null ? (b.point === null ? 0 : 1) : b.point === null ? -1
          : rootOrderScores.get(key(b.point)) - rootOrderScores.get(key(a.point)) || b.baseScore - a.baseScore || order(a, b));
      } else roots.sort((a, b) => prior(b.point) - prior(a.point) || b.baseScore - a.baseScore || order(a, b));`);
  }else if(kind==='runtime'){
    replace('from "./MultiplayerHardRollout.js?v=20261023-hard2"','from "./MultiplayerHardAnchorOrderRolloutV1.mjs"');
    replace('from "./MultiplayerHardFallback.js?v=20261023-hard2"','from "../../web前端/MultiplayerHardFallback.js?v=20261023-hard2"');
    replace('export function createHardRuntimeV2(engine, medium) {','export function createHardAnchorOrderSearchV1(engine, medium, { rootOrderResolver = null } = {}) {');
    replace('const started = performance.now(), deadline = started + this.timeMs;',
      'const started = performance.now(), deadline = this.absoluteDeadline ?? (started + this.timeMs);');
    replace('fallbackPolicy: readyFallback, timeMs: this.timeMs, rolloutPlies: [12,24], publishCompletedComparisons: true });',
      'fallbackPolicy: readyFallback, timeMs: this.timeMs, rolloutPlies: [12,24], publishCompletedComparisons: true, rootOrderResolver });');
  }else throw new Error('Unknown Hard derivation');
  return `// GENERATED ISOLATED ORDER-ONLY ${kind.toUpperCase()}; original SHA256 ${ORIGINALS[kind]}.\n`+source;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const entries=[['rollout','../../web前端/MultiplayerHardRollout.js','./MultiplayerHardAnchorOrderRolloutV1.mjs'],
    ['runtime','../../web前端/MultiplayerHardRuntime.js','./MultiplayerHardAnchorOrderSearchV1.generated.mjs']];
  const files=[];
  for(const[kind,input,output]of entries){const source=deriveHardAnchorOrder(kind,await readFile(new URL(input,import.meta.url)));
    await writeFile(new URL(output,import.meta.url),source,{flag:'wx'});files.push({kind,original:{path:input,sha256:ORIGINALS[kind]},generated:{path:output,sha256:sha(source)}});}
  await writeFile(new URL('./hard-anchor-gnn-order-v1.manifest.json',import.meta.url),JSON.stringify({schema:'lifeline-hard-anchor-order-derived-v1',files,
    changes:['Relocated imports','Optional rootOrderResolver only after full root collection; no published prior/tie changes','Original Hard runtime forwards optional resolver','Optional absoluteDeadline includes outer candidate validation; omitted retains original Hard deadline'],
    teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true},null,2)+'\n',{flag:'wx'});
}
