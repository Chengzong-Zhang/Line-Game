// Reuse the checked bounded harness, changing only the two compared adapters.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const sha = value => createHash('sha256').update(value).digest('hex');
const original = await readFile(new URL('./benchmark-hard-heuristic-v2.mjs', import.meta.url));
let text = original.toString('utf8');
const replace = (from,to) => { assert.equal(text.split(from).length,2,from); text=text.replace(from,to); };
replace('./hard-heuristic-anytime-v2.manifest.json','./hard-deferred-root-v1.manifest.json');
replace("import('./MultiplayerHardHeuristicRuntimeV2.generated.mjs')", "import('./MultiplayerHardDeferredRootRuntime.generated.mjs')");
replace('const runtime = await adapter.loadHardExperimentRuntime(variant, engine);',
  "const oldAdapter = await import('./MultiplayerHardHeuristicRuntimeV2.generated.mjs');\n"+
  "  const runtime = await (variant === 'baseline-hard' ? oldAdapter : adapter).loadHardExperimentRuntime('candidate-hard', engine);");
replace("schema: 'lifeline-hard-heuristic-v2-bounded-latency-v1'", "schema: 'lifeline-hard-deferred-root-bounded-latency-v1',\n"+
  `    predecessorHarnessSha256: '${sha(original)}', comparison: 'frozen Hard v2 versus deferred-root-only candidate'`);
replace('benchmark-hard-heuristic-v2.mjs <large|v4>', 'benchmark-hard-deferred-root-v1.mjs <large|v4>');
replace('// Independent bounded latency/legal-output comparison for the isolated Hard v2.',
  '// Generated bounded comparison: frozen Hard v2 vs native-on-use root validation.');
const target = new URL('./benchmark-hard-deferred-root-v1.mjs',import.meta.url);
const old = await readFile(target).catch(e => e.code==='ENOENT' ? null : Promise.reject(e));
if(old) assert.equal(sha(old),sha(text)); else await writeFile(target,text,{flag:'wx'});
console.log(JSON.stringify({status:'PREPARED_NOT_RUN',harnessSha256:sha(text),predecessorHarnessSha256:sha(original)}));
