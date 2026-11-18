// Read-only native replay of exported lab sessions. Writes one new scratch receipt.
// It does not execute the candidate, validate AI authorship or measure browser timing.
import { createHash } from 'node:crypto';
import { open, readFile, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../../..');
const check = (ok, msg) => { if (!ok) throw new Error(msg); };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
const equal = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const norm = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const inside = (path, parent) => norm(path).startsWith(`${norm(parent)}${sep}`);
const args = process.argv.slice(2), flags = ['--bundle', '--raw-dir', '--output'];
check(args.length === 6 && flags.every(f => args.filter(x => x === f).length === 1)
  && args.every((v, i) => i % 2 ? isAbsolute(v) : flags.includes(v)),
'Usage: node verify-relation-browser-evidence.mjs --bundle ABS_PACKAGE --raw-dir ABS_RAW --output ABS_NEW_REPORT');
const option = flag => resolve(args[args.indexOf(flag) + 1]);
const bundle = await realpath(option('--bundle')), rawDir = await realpath(option('--raw-dir'));
const output = option('--output'), scratch = await realpath(resolve(root, 'working/tmp'));
const outputParent = await realpath(dirname(output));
check(inside(output, scratch) && inside(outputParent, scratch) && norm(outputParent) === norm(dirname(output))
  && !inside(output, bundle) && !inside(output, rawDir), 'Output must be a new local scratch file outside bundle and raw inputs');
check((await stat(bundle)).isDirectory() && (await stat(rawDir)).isDirectory(), 'Expected package and raw directories');

const observed = new Map();
async function readStable(path) {
  const physical = await realpath(path), bytes = await readFile(physical), hash = sha(bytes);
  const previous = observed.get(physical);
  check(!previous || previous === hash, `File changed while reading: ${physical}`);
  observed.set(physical, hash); return bytes;
}
const fileIn = async (base, name) => {
  check(typeof name === 'string' && name.length > 0 && !name.includes('\\')
    && !name.startsWith('/') && name.split('/').every(part => part && part !== '.' && part !== '..'), 'Unsafe package path');
  const physical = await realpath(resolve(base, ...name.split('/')));
  check(inside(physical, base) && (await stat(physical)).isFile(), `Path escaped or is not a file: ${name}`);
  return readStable(physical);
};
const manifestBytes = await fileIn(bundle, 'offline-manifest.json');
const receiptBytes = await fileIn(bundle, 'build-receipt.json');
const manifest = JSON.parse(manifestBytes), receipt = JSON.parse(receiptBytes);
const { integrity: receiptIntegrity, ...receiptBody } = receipt;
check(receiptIntegrity === digest(receiptBody) && manifest.schema === 'lifeline-relation-play-lab-v1'
  && receipt.schema === 'lifeline-relation-play-lab-build-v1' && hex(manifest.version)
  && receipt.version === manifest.version && Array.isArray(manifest.files), 'Invalid bundle metadata');
check(manifest.version === digest({ schema: manifest.schema, files: manifest.files,
  workerTemplateSha256: manifest.worker?.template_sha256 }), 'Package version mismatch');
const packageFiles = new Map();
for (const item of manifest.files) {
  check(item && typeof item.path === 'string' && Number.isSafeInteger(item.size) && item.size >= 0
    && hex(item.sha256) && !packageFiles.has(item.path), 'Invalid or duplicate package manifest entry');
  const bytes = await fileIn(bundle, item.path);
  check(bytes.length === item.size && sha(bytes) === item.sha256, `Package file mismatch: ${item.path}`);
  packageFiles.set(item.path, bytes);
}
const workerBytes = await fileIn(bundle, manifest.worker?.path);
check(workerBytes.length === manifest.worker.size && sha(workerBytes) === manifest.worker.sha256, 'Offline worker mismatch');
check(receipt.packaged_resources === packageFiles.size, 'Package resource count mismatch');
const configPath = 'web/tools/relation-play-lab-20261118/config.mjs';
const configText = packageFiles.get(configPath)?.toString('utf8');
const match = configText?.match(/^export const LAB_CONFIG = Object\.freeze\((.*)\);\r?\n?$/);
check(match, 'Invalid generated lab config');
const config = JSON.parse(match[1]), candidateBytes = packageFiles.get('web/assets/candidate.json');
check(candidateBytes && hex(config.candidateSha256) && hex(config.candidateIdentity)
  && sha(candidateBytes) === config.candidateSha256 && config.candidateURL === '../../assets/candidate.json'
  && receipt.candidate_sha256 === config.candidateSha256 && receipt.candidate_identity === config.candidateIdentity
  && receipt.fit_receipt_sha256 === config.receiptSha256 && receipt.dataset_manifest_sha256 === config.manifestSha256,
'Candidate/config/receipt mismatch');
const candidate = JSON.parse(candidateBytes).body;
check(candidate?.identity === config.candidateIdentity && candidate.runtime_admitted === false
  && candidate.schema === 'lifeline-defensive-relation-policy-v1' && candidate.size === 11,
'Candidate body scope mismatch');
const expectedSettings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1', startPlayer: 'BLACK' };
check(equal(config.settings, expectedSettings) && JSON.parse(packageFiles.get('web/package.json')).type === 'module',
  'Unexpected settings or module scope');

// Recursively bind all literal relative imports of the exact packaged replay
// engine and serializer. Package manifest separately binds every package file.
const closure = new Set(), pending = ['web/web前端/GameEngine.js', 'web/web前端/AIStateProtocol.js'];
const imports = /\b(?:import|export)\s+(?:[^;"']*?\s+from\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/gs;
while (pending.length) {
  const name = pending.shift(); if (closure.has(name)) continue;
  const bytes = packageFiles.get(name); check(bytes, `Missing replay dependency: ${name}`); closure.add(name);
  for (const m of bytes.toString('utf8').matchAll(imports)) {
    const spec = m[1] ?? m[2];
    check(spec.startsWith('.'), `Non-relative replay import: ${name}: ${spec}`);
    const next = posix.normalize(posix.join(posix.dirname(name), spec.split(/[?#]/)[0]));
    check(!next.startsWith('../') && packageFiles.has(next), `Missing relative dependency: ${next}`); pending.push(next);
  }
}
const replaySourceHashes = Object.fromEntries([...closure].sort().map(path => [path, sha(packageFiles.get(path))]));
const verifierSha256 = sha(await readStable(self));
const { GameEngine } = await import(pathToFileURL(resolve(bundle, 'web/web前端/GameEngine.js')).href);
const { serializeEngineState } = await import(pathToFileURL(resolve(bundle, 'web/web前端/AIStateProtocol.js')).href);

const required = ['before-offline.json', 'after-offline-reload.json', 'after-offline-new-tab.json',
  'pass-response.json', 'white-first-response.json', 'terminal-session.json'];
const optional = ['import-terminal-fixed.json', 'terminal-export-fixed.json'];
const raw = new Map();
for (const name of required) raw.set(name, await fileIn(rawDir, name));
for (const name of optional) {
  try { raw.set(name, await fileIn(rawDir, name)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
check(raw.get(required[0]).equals(raw.get(required[1])) && raw.get(required[0]).equals(raw.get(required[2])),
  'Three offline restore exports must be byte-identical');
const results = {};
for (const [name, bytes] of raw) {
  check(bytes.length <= 2 * 1024 * 1024, `Oversize session: ${name}`);
  const envelope = JSON.parse(bytes), body = envelope?.body;
  check(body && envelope.integrity === digest(body), `Session integrity mismatch: ${name}`);
  check(body.format === 'lifeline-relation-play-session-v1' && body.candidateSha256 === config.candidateSha256
    && body.candidateIdentity === config.candidateIdentity && equal(body.settings, config.settings)
    && ['BLACK', 'WHITE'].includes(body.humanSeat) && typeof body.gameId === 'string'
    && body.gameId.length > 0 && body.gameId.length <= 100 && Array.isArray(body.actions)
    && body.actions.length <= 2000, `Session identity mismatch: ${name}`);
  const engine = new GameEngine(config.settings), automaticSkips = [], passResponses = [];
  for (let i = 0; i < body.actions.length; i++) {
    const action = body.actions[i], previousSkips = engine.consecutiveSkips;
    check(!engine.gameOver && action && action.actor === engine.currentPlayer && ['move', 'skip'].includes(action.type),
      `Actor or terminal mismatch: ${name} step ${i + 1}`);
    if (action.type === 'move') {
      check(Array.isArray(action.point) && action.point.length === 2 && action.point.every(Number.isInteger)
        && engine.getLegalMoves().some(move => equal(move.point, action.point)), `Illegal move: ${name} step ${i + 1}`);
    } else check(action.point === null, `Invalid PASS: ${name} step ${i + 1}`);
    const result = action.type === 'move' ? engine.playMove(action.point) : engine.skipTurn();
    check(result.success, `Native action rejected: ${name} step ${i + 1}`);
    const skipped = action.type === 'move' ? engine.consecutiveSkips
      : Math.max(0, engine.consecutiveSkips - previousSkips - 1);
    if (skipped > 0) automaticSkips.push({ actionNumber: i + 1, count: skipped, terminal: engine.gameOver,
      nextActor: engine.currentPlayer });
    const next = body.actions[i + 1];
    if (action.type === 'skip' && action.actor === body.humanSeat && next && next.actor !== body.humanSeat)
      passResponses.push({ passActionNumber: i + 1, responseActionNumber: i + 2,
        responseHasSelfReportedAI: Boolean(next.ai) });
  }
  const state = serializeEngineState(engine);
  check(equal(state, body.finalState), `Complete final state mismatch: ${name}`);
  if (engine.hasPendingTerritoryUpdate()) engine._updateTerritories();
  const areas = Object.fromEntries(engine.activePlayers.map(player => [player, engine.cachedTerritories[player].area]));
  check(Object.values(areas).every(area => Number.isInteger(area) && area >= 0), `Invalid native discrete area: ${name}`);
  const first = body.actions[0];
  results[name] = { sha256: sha(bytes), gameId: body.gameId, humanSeat: body.humanSeat,
    actions: body.actions.length, initialActor: config.settings.startPlayer,
    firstRecordedActor: first?.actor ?? null, firstActionSelfReportsAI: Boolean(first?.ai),
    selfReportedAIRows: body.actions.filter(a => Boolean(a.ai)).length,
    passResponses, automaticSkips, gameOver: engine.gameOver,
    nativeDiscreteArea: areas, nativeWinner: engine.getWinner(), finalStateSha256: digest(state),
    evidenceRole: name.includes('terminal') ? 'terminal fixture import/export; not a human strength result' : 'exported session record' };
}
check(results['terminal-session.json'].gameOver, 'Terminal fixture export was not terminal');
const firstSeat = results['before-offline.json'], secondSeat = results['white-first-response.json'];
const observations = {
  humanFirstRecorded: firstSeat.humanSeat === 'BLACK' && firstSeat.firstRecordedActor === 'BLACK',
  humanSecondAndFirstActionSelfReportsAI: secondSeat.humanSeat === 'WHITE'
    && secondSeat.firstRecordedActor === 'BLACK' && secondSeat.firstActionSelfReportsAI,
  humanPassFollowedBySelfReportedAIResponse: results['pass-response.json'].passResponses
    .some(row => row.responseHasSelfReportedAI),
  anyNativeReplayAutomaticSkip: Object.values(results).some(row => row.automaticSkips.length > 0),
};
// Do not certify any timings, origins of AI moves, browser behavior, or model execution from self-reported data.
const report = { schema: 'lifeline-relation-browser-evidence-v1', status: 'PASS_NATIVE_REPLAY_AND_IDENTITY',
  verifierSha256, replaySourceHashes, bundle: { path: bundle, version: manifest.version,
    manifestSha256: sha(manifestBytes), receiptSha256: sha(receiptBytes), workerSha256: sha(workerBytes),
    candidateSha256: config.candidateSha256, candidateIdentity: config.candidateIdentity,
    configSha256: sha(packageFiles.get(configPath)), files: packageFiles.size },
  threeRestoreExportsByteIdentical: true, observations, sessions: results,
  limitations: ['Package and raw session hashes show identity and detect drift, not trusted authorship.',
    'Replays use the package native engine and do not independently prove its rules.',
    'AI metadata, request IDs and timings are self-reported: they do not prove model inference or actual latency.',
    'Export files do not alone prove browser UI interaction, offline state, or human authorship.',
    'The terminal fixture is imported evidence, not a human match or strength test.'],
};
for (const [path, hash] of observed) check(sha(await readFile(path)) === hash, `Input changed before receipt: ${path}`);
const file = await open(output, 'wx');
try { await file.writeFile(`${JSON.stringify(report, null, 2)}\n`); await file.sync(); } finally { await file.close(); }
console.log(JSON.stringify({ status: report.status, output, sha256: sha(await readFile(output)), observations }));
