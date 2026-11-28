// Prepare unused application modules from the frozen, development-tested V2.
// This command never changes routing, Worker imports, selection or cache versions.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const run = resolve(ROOT, 'local_artifacts/multiplayer-20261023/hard-strength-v2');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const unseal = raw => { const { integrity, ...body } = raw; assert.equal(integrity, sha(JSON.stringify(body))); return body; };
const protocolBytes = await readFile(resolve(run, 'protocol.json'));
const protocol = unseal(JSON.parse(protocolBytes));
const manifestHash = '8d89b9074be7a79b706a345eedfeda2d174337061e9424ebe8ff526ba41668bc';
assert.equal(protocol.schema, 'lifeline-hard-strength-protocol-v2');
assert.equal(protocol.hardManifestSha256, manifestHash);
const frozenHashes = Object.fromEntries(Object.entries(protocol.frozen).map(([name, hash]) => [name.replaceAll('\\', '/'), hash]));
assert.equal(Object.keys(frozenHashes).length, Object.keys(protocol.frozen).length, 'Unique normalized frozen paths');
const inputs = {}, outputs = {};
async function frozen(name) {
  const bytes = await readFile(resolve(run, 'frozen', name));
  assert.equal(sha(bytes), frozenHashes[name], `Frozen source ${name}`);
  inputs[name] = sha(bytes); return bytes.toString();
}
async function put(name, source) {
  const path = resolve(ROOT, 'web/web前端', name), bytes = Buffer.from(source);
  const prior = await readFile(path).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
  if (prior) assert.equal(sha(prior), sha(bytes), `Preserve existing ${name}`);
  else await writeFile(path, bytes, { flag: 'wx' });
  outputs[relative(ROOT, path).replaceAll('\\', '/')] = sha(bytes);
}
const replace = (source, before, after) => {
  assert.equal(source.split(before).length, 2, `Exact transformation ${before}`);
  return source.replace(before, after);
};
const prefix = 'web/tools/experiments/';
await frozen(prefix + 'hard-heuristic-anytime-v2.manifest.json');
await put('MultiplayerHardValue.js', await frozen(prefix + 'MultiplayerHardHeuristicValue.generated.mjs'));
let fallback = await frozen(prefix + 'HardDeadlineFallbackV2.mjs');
fallback = fallback.replaceAll('from "../../web前端/', 'from "./');
await put('MultiplayerHardFallback.js', fallback);
let rollout = await frozen(prefix + 'MultiplayerHardHeuristicRolloutV2.generated.mjs');
rollout = rollout.replaceAll('from "../../web前端/', 'from "./');
rollout = replace(rollout, 'from "./MultiplayerHardHeuristicValue.generated.mjs"', 'from "./MultiplayerHardValue.js?v=20261023-hard2"');
await put('MultiplayerHardRollout.js', rollout);
let runtime = await frozen(prefix + 'MultiplayerHardHeuristicRuntimeV2.generated.mjs');
runtime = replace(runtime, '// Isolated v2 adapter. No production registration or strength qualification.',
  '// Hard V2 application factory. Registration and qualification remain external.');
runtime = replace(runtime, 'import { createMediumRuntime } from "../../web前端/MultiplayerRuntime.js";\n', '');
runtime = replace(runtime, 'import { loadHardExperimentRuntime as loadV1 } from "./MultiplayerHardHeuristicRuntime.generated.mjs";\n', '');
runtime = replace(runtime, 'from "./MultiplayerHardHeuristicRolloutV2.generated.mjs"', 'from "./MultiplayerHardRollout.js?v=20261023-hard2"');
runtime = replace(runtime, 'from "./HardDeadlineFallbackV2.mjs"', 'from "./MultiplayerHardFallback.js?v=20261023-hard2"');
runtime = replace(runtime, 'export async function loadHardExperimentRuntime(variant, engine) {\n'
  + '  if (!["baseline-hard", "candidate-hard"].includes(variant) || ![3,4,5,6].includes(engine.playerCount)',
  'export function createHardRuntimeV2(engine, medium) {\n  if (![3,4,5,6].includes(engine.playerCount)');
runtime = replace(runtime, '  if (variant === "baseline-hard") return loadV1(variant, engine);\n'
  + '  const medium = await createMediumRuntime(engine);\n', '');
runtime = replace(runtime, 'id: "multiplayer-hard-heuristic-deadline-v2-experiment",',
  `implementationId: "multiplayer-hard-heuristic-deadline-v2", sourceManifestSha256: "${manifestHash}",`);
runtime = replace(runtime, 'evidenceTier: "unqualified-isolated-algorithm-candidate"', 'evidenceTier: "unqualified-application-algorithm-candidate"');
await put('MultiplayerHardRuntime.js', runtime);
const dependencyHashes = {};
for (const name of ['GameEngine.js', 'AIEngine.js', 'MultiplayerSearch.js', 'ThreePlayerSearchAI.js']) {
  const source = await frozen('web/web前端/' + name), live = await readFile(resolve(ROOT, 'web/web前端', name));
  assert.equal(sha(live), sha(source), `Application dependency drift: ${name}`);
  dependencyHashes['web/web前端/' + name] = sha(live);
}
assert(process.argv[2], 'Fresh preparation receipt path required');
const report = { schema: 'lifeline-hard-v2-application-preparation-v1', status: 'PREPARED_UNUSED_APPLICATION_MODULES',
  arenaProtocolSha256: sha(protocolBytes), arenaIdentity: sha(JSON.stringify(protocol)), sourceManifestSha256: manifestHash,
  sourceHashes: inputs, outputHashes: outputs, dependencyHashes,
  generatorSha256: sha(await readFile(fileURLToPath(import.meta.url))), command: [process.execPath, ...process.argv.slice(1)],
  transformations: ['Relocate module imports to application files.', 'Inject the already loaded Medium runtime instead of importing Runtime back.',
    'Remove the isolated experiment variant switch; keep the native-board validation.', 'Expose implementation identity and exact parent manifest provenance.'],
  unchanged: ['Fallback, rollout and value algorithm bodies', '650ms shared deadline', '12/24 horizons', 'All-root policy and ranking qualification',
    'Completed-comparison publication and explicit partial statistics', 'Native terminal scoring and PASS handling'],
  routeChanged: false, workerChanged: false, selectionChanged: false, cacheVersionsChanged: false,
  limits: ['Prepared modules are unused and do not change the application.', 'Browser gate, local integration, playing strength and production release are separate.'] };
await writeFile(resolve(process.argv[2]), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, files: Object.keys(outputs), routeChanged: false }));
