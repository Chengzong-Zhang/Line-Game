// Independent reverse-derivation audit. Reads bytes only; never invokes AI.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
const repo = new URL('../../../', import.meta.url), sha = x => createHash('sha256').update(x).digest('hex');
const read = name => readFile(new URL(name, repo));
const preparationPath = 'docs/verification/multiplayer-20261022/hard-v2-application-preparation-v1.json';
const bytes = await read(preparationPath), preparation = JSON.parse(bytes);
assert.equal(preparation.status, 'PREPARED_UNUSED_APPLICATION_MODULES');
for (const section of ['outputHashes', 'dependencyHashes']) for (const [name, hash] of Object.entries(preparation[section]))
  assert.equal(sha(await read(name)), hash, name);
for (const [name, hash] of Object.entries(preparation.sourceHashes))
  assert.equal(sha(await read('local_artifacts/multiplayer-20261023/hard-strength-v2/frozen/' + name)), hash, name);
const reverse = (text, before, after) => { assert.equal(text.split(before).length, 2, before); return text.replace(before, after); };
const sourcePrefix = 'web/tools/experiments/';
const rows = [], check = (file, source, original) => {
  assert.equal(sha(source), preparation.sourceHashes[sourcePrefix + original]);
  rows.push({ file, original, reconstructedSourceSha256: sha(source), exact: true });
};
check('MultiplayerHardValue.js', await read('web/web前端/MultiplayerHardValue.js'), 'MultiplayerHardHeuristicValue.generated.mjs');
check('MultiplayerHardFallback.js', (await read('web/web前端/MultiplayerHardFallback.js')).toString()
  .replaceAll('from "./', 'from "../../web前端/'), 'HardDeadlineFallbackV2.mjs');
let rollout = (await read('web/web前端/MultiplayerHardRollout.js')).toString();
rollout = reverse(rollout, 'from "./MultiplayerHardValue.js?v=20261023-hard2"', 'from "./MultiplayerHardHeuristicValue.generated.mjs"');
for (const file of ['GameEngine.js', 'AIEngine.js', 'MultiplayerSearch.js'])
  rollout = reverse(rollout, `from "./${file}"`, `from "../../web前端/${file}"`);
check('MultiplayerHardRollout.js', rollout, 'MultiplayerHardHeuristicRolloutV2.generated.mjs');
let runtime = (await read('web/web前端/MultiplayerHardRuntime.js')).toString();
runtime = reverse(runtime, '// Hard V2 application factory. Registration and qualification remain external.\n',
  '// Isolated v2 adapter. No production registration or strength qualification.\n'
  + 'import { createMediumRuntime } from "../../web前端/MultiplayerRuntime.js";\n'
  + 'import { loadHardExperimentRuntime as loadV1 } from "./MultiplayerHardHeuristicRuntime.generated.mjs";\n');
runtime = reverse(runtime, 'from "./MultiplayerHardRollout.js?v=20261023-hard2"', 'from "./MultiplayerHardHeuristicRolloutV2.generated.mjs"');
runtime = reverse(runtime, 'from "./MultiplayerHardFallback.js?v=20261023-hard2"', 'from "./HardDeadlineFallbackV2.mjs"');
runtime = reverse(runtime, 'export function createHardRuntimeV2(engine, medium) {\n  if (![3,4,5,6].includes(engine.playerCount)',
  'export async function loadHardExperimentRuntime(variant, engine) {\n'
  + '  if (!["baseline-hard", "candidate-hard"].includes(variant) || ![3,4,5,6].includes(engine.playerCount)');
runtime = reverse(runtime, '  const fallback = new HardDeadlineFallbackV2(medium.policySpec, {',
  '  if (variant === "baseline-hard") return loadV1(variant, engine);\n'
  + '  const medium = await createMediumRuntime(engine);\n'
  + '  const fallback = new HardDeadlineFallbackV2(medium.policySpec, {');
runtime = reverse(runtime, `implementationId: "multiplayer-hard-heuristic-deadline-v2", sourceManifestSha256: "${preparation.sourceManifestSha256}",`,
  'id: "multiplayer-hard-heuristic-deadline-v2-experiment",');
runtime = reverse(runtime, 'evidenceTier: "unqualified-application-algorithm-candidate"', 'evidenceTier: "unqualified-isolated-algorithm-candidate"');
check('MultiplayerHardRuntime.js', runtime, 'MultiplayerHardHeuristicRuntimeV2.generated.mjs');
const applicationRuntime = await read('web/web前端/MultiplayerRuntime.js');
assert.equal(sha(applicationRuntime), 'f7c63ec64a32a9af50b4861b77d41594e4dd73f890fbd5b72a39ca8d59a63f7f');
assert(!applicationRuntime.toString().includes('MultiplayerHardRuntime'), 'Prepared factory must remain unregistered before browser acceptance');
assert.equal(preparation.routeChanged, false); assert.equal(preparation.workerChanged, false);
const output = resolve(process.argv[2] ?? ''); assert(process.argv[2] && !existsSync(output), 'Fresh receipt required');
const report = { schema: 'lifeline-hard-v2-application-reverse-audit-v1', status: 'PASS_UNUSED_APPLICATION_REVERSE_DERIVATION',
  command: [process.execPath, ...process.argv.slice(1)], preparationPath, preparationSha256: sha(bytes),
  harnessSha256: sha(await read('web/tools/experiments/audit-hard-v2-application-preparation-v1.mjs')),
  sourceHashes: preparation.sourceHashes, outputHashes: preparation.outputHashes, dependencyHashes: preparation.dependencyHashes,
  runtimeSha256: sha(applicationRuntime), rows,
  limits: ['Static reverse-derivation only. No search, timing, strength or browser test.',
    'Application routing remains unchanged. Later routing must retain implementation/provenance metadata and pass separate verification.'] };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, files: rows.length }));
