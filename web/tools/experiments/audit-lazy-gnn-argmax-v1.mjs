// File-only independent receipt audit: no game/model/Worker modules imported.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const SELF = fileURLToPath(import.meta.url), HERE = dirname(SELF), ROOT = resolve(HERE, '../../..');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const evidence = {};
async function read(path) {
  const absolute = resolve(ROOT, path), bytes = await readFile(absolute);
  evidence[relative(ROOT, absolute).replaceAll('\\', '/')] = sha(bytes); return bytes;
}
const EXPECTED = '34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a';
const reports = [];
for (const scope of ['quick', 'all']) reports.push(JSON.parse(await read(`docs/verification/multiplayer-20261022/lazy-gnn-argmax-${scope}-v1.json`)));
const [quick, all] = reports;
assert.deepEqual(quick.sourceHashes, all.sourceHashes); assert.equal(Object.keys(all.sourceHashes).length, 8);
assert.deepEqual(quick.pinnedInputs, all.pinnedInputs); assert.deepEqual(quick.inputHashes, all.inputHashes);
for (const [path, expected] of Object.entries(all.sourceHashes)) assert.equal(sha(await read(resolve(HERE, path))), expected, path);
const bytes = {};
for (const [name, path] of Object.entries({ probes: all.pinnedInputs.probesPath, fixtures: all.pinnedInputs.fixturesPath, asset: all.pinnedInputs.assetPath })) {
  bytes[name] = await read(path); assert.equal(sha(bytes[name]), all.pinnedInputs.hashes[name]);
}
const data = JSON.parse(bytes.probes), fixtures = JSON.parse(bytes.fixtures);
assert.equal(resolve(data.asset_path), resolve(all.pinnedInputs.assetPath));
assert.equal(data.spec.asset_sha256, EXPECTED); assert.equal(sha(bytes.asset), EXPECTED);
assert.equal(data.probes.length, 88); assert.equal(new Set(data.probes.map(row => row.id)).size, 88);
assert.equal(fixtures.length, 12);
const summary = {};
for (const report of reports) {
  assert.equal(report.schema, 'lifeline-lazy-gnn-argmax-correctness-v1');
  assert.equal(report.status, 'PASS_LAZY_GNN_ARGMAX_CORRECTNESS'); assert.equal(report.error, undefined);
  assert.equal(report.sourceHashesUnchanged, true); assert.equal(report.inputHashesUnchanged, true);
  assert.deepEqual(report.inputHashes, report.pinnedInputs.hashes); assert.equal(report.modelAssetSha256, EXPECTED);
  assert.equal(report.maximumWallMs, 60000); assert(report.elapsedMs > 0 && report.elapsedMs < report.maximumWallMs);
  assert.equal(report.command[report.command.indexOf('--scope') + 1], report.scope);
  assert.equal(Number(report.command[report.command.indexOf('--max-ms') + 1]), report.maximumWallMs);
  const probes = report.scope === 'all' ? data.probes : [3,4,5,6].flatMap(players => [5,15].map(size =>
    data.probes.find(row => row.state.playerCount === players && row.state.gridSize === size)));
  const late = fixtures.filter(row => report.scope === 'all' || row.state.turnCount === 128);
  assert(probes.every(Boolean)); assert.equal(probes.length, report.scope === 'all' ? 88 : 8);
  assert.equal(late.length, report.scope === 'all' ? 12 : 4);
  const states = [...probes.map(row => ({ name: `real-${row.id}`, state: row.state })),
    ...late.map(row => ({ name: `late-p${row.state.playerCount}-turn${row.state.turnCount}`, state: row.state }))];
  const names = states.map(row => row.name);
  for (const players of [3,4,5,6]) names.push(`p${players}-equal-logits-coordinate-tie`,
    `p${players}-distinct-float32-rounded-prior-tie`, `p${players}-highest-logit-superko-rejected`, `p${players}-all-placement-hashes-forbidden`);
  names.push('interruption-throws-without-pass-or-caller-mutation', 'nonfinite-logit-rejected');
  assert.deepEqual(report.rows.map(row => row.name), names); assert.equal(new Set(names).size, names.length);
  assert.equal(report.realProbes, probes.length); assert.equal(report.lateFixtures, late.length); assert.equal(report.syntheticChecks, 18);
  assert.equal(report.checks, names.length); assert.equal(report.checks, report.scope === 'all' ? 118 : 30);
  for (const row of report.rows) assert.equal(row.pass, true);
  for (const [index, { state }] of states.entries()) {
    const row = report.rows[index];
    assert.equal(row.players, state.playerCount); assert.equal(row.size, state.gridSize); assert.equal(row.turn, state.turnCount);
    assert.equal(row.rankedPositions, state.gridEntries.length);
  }
  for (const row of report.rows.slice(0, -2)) {
    assert.equal(row.emptyMaskCalls, 1); assert.equal(row.exactOriginalPriorArgmax, true);
    assert.equal(row.completeLegalDistributionReturned, false);
    assert.equal(row.originalFullEvaluations, Number(row.ambiguousLogitFallback));
    assert(Number.isInteger(row.nativeLegalProbes) && row.nativeLegalProbes > 0 && row.nativeLegalProbes <= row.rankedPositions);
    assert(Number.isInteger(row.legalPlacements) && row.legalPlacements >= 0 && row.legalPlacements <= row.rankedPositions);
  }
  for (const players of [3,4,5,6]) {
    const named = suffix => report.rows.find(row => row.name === `p${players}-${suffix}`);
    assert.equal(named('equal-logits-coordinate-tie').ambiguousLogitFallback, false);
    assert.equal(named('distinct-float32-rounded-prior-tie').ambiguousLogitFallback, true);
    assert.equal(named('highest-logit-superko-rejected').superkoRejected, 1);
    const empty = named('all-placement-hashes-forbidden'); assert.equal(empty.legalPlacements, 0);
    assert.equal(empty.nativeLegalProbes, empty.rankedPositions);
  }
  summary[report.scope] = { checks: report.checks, realProbes: probes.length, lateFixtures: late.length, syntheticChecks: 18,
    players: [...new Set(states.map(row => row.state.playerCount))], sizes: [...new Set(states.map(row => row.state.gridSize))].sort((a,b) => a-b),
    elapsedMs: report.elapsedMs, recordedNearTieFallbacks: report.rows.filter(row => row.ambiguousLogitFallback).length };
}
for (const row of quick.rows) assert.deepEqual(row, all.rows.find(other => other.name === row.name), `Overlapping case ${row.name}`);
for (const [path, hash] of Object.entries(evidence)) assert.equal(sha(await readFile(resolve(ROOT, path))), hash, 'Audit input drift');
const output = { schema: 'lifeline-lazy-gnn-argmax-independent-receipt-audit-v1', status: 'PASS_SOURCE_INPUT_COVERAGE_RECEIPT_AUDIT',
  command: [process.execPath, ...process.argv.slice(1)], auditorSha256: sha(await readFile(SELF)), auditedAt: new Date().toISOString(),
  evidenceHashes: evidence, sourcesVerified: 8, inputsVerified: 3, summary, uniqueCases: all.checks,
  recordedAssertionsReviewed: ['Unmasked forward equals all original Float32 logit bits and exact value/PASS scalars.',
    'Returned point equals original normalized-prior argmax, including subnormal distinct logits rounded to a prior tie.',
    'Complete history remains visible to native legality; highest-logit Superko and no-legal-placement cases are covered.',
    'Caller rule state and object references survive successful, interrupted and rejected calls.',
    'One empty legal-mask evaluation; full original distribution only on the explicit near-tie fallback; no prior is returned.'],
  limits: ['File-only independent verification of existing receipts and their checked assertion scope; no repeated inference.',
    'Quick cases are a subset of all; 30 + 118 is not 148 independent cases.',
    'Execution duration is not a response latency comparison. No performance, strength, training, production admission or integration claim.'] };
assert(process.argv[2], 'Fresh output path required');
await writeFile(resolve(process.argv[2]), JSON.stringify(output, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: output.status, uniqueCases: output.uniqueCases, summary }));
