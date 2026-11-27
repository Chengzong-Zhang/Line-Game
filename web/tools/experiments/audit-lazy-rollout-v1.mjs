// File-only audit: no inference, rule execution or rollout imported.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const SELF = fileURLToPath(import.meta.url), HERE = dirname(SELF), ROOT = resolve(HERE, '../../..');
const sha = bytes => createHash('sha256').update(bytes).digest('hex'), hashes = {};
async function read(path) {
  const absolute = resolve(ROOT, path), bytes = await readFile(absolute);
  hashes[relative(ROOT, absolute).replaceAll('\\', '/')] = sha(bytes); return bytes;
}
const replace = (source, before, after) => {
  assert.equal(source.split(before).length, 2, `Exactly one reverse transformation: ${before}`);
  return source.replace(before, after);
};
const report = JSON.parse(await read('docs/verification/multiplayer-20261022/lazy-rollout-v1.json'));
assert.equal(report.schema, 'lifeline-lazy-rollout-equivalence-v1'); assert.equal(report.status, 'PASS_LAZY_ROLLOUT_EQUIVALENCE');
assert.equal(report.sourceHashesUnchanged, true); assert.equal(report.inputHashesUnchanged, true);
assert.equal(report.error, undefined); assert.equal(report.checks, 29); assert.equal(report.maximumWallMs, 60000);
assert(report.elapsedMs > 0 && report.elapsedMs < report.maximumWallMs);
for (const [path, expected] of Object.entries(report.sourceHashes)) assert.equal(sha(await read(resolve(HERE, path))), expected, path);
const manifest = JSON.parse(await read(resolve(HERE, 'multiplayer-lazy-rollout-v1.manifest.json')));
assert.equal(manifest.schema, 'lifeline-lazy-rollout-derived-v1');
for (const field of ['liveSourceChanged', 'teacherQualified', 'strengthVerified', 'productionPromoted']) assert.equal(manifest[field], false);
assert.equal(manifest.candidateOnly, true);
assert.equal(manifest.original.sha256, report.sourceHashes[manifest.original.path]);
assert.equal(manifest.generated.sha256, report.sourceHashes[manifest.generated.path]);
const native = (await read(resolve(HERE, manifest.original.path))).toString().replaceAll('\r\n', '\n');
let derived = (await read(resolve(HERE, manifest.generated.path))).toString();
derived = replace(derived, `// GENERATED ISOLATED LAZY ROOT-PRIOR EXPERIMENT; original SHA256 ${manifest.original.sha256}.\n`, '');
derived = replace(derived, 'rootPriors = null, rootPriorResolver = null, timeMs', 'rootPriors = null, timeMs');
derived = replace(derived, 'fallbackMove, rootPriors, rootPriorResolver, timeMs, minimumImprovement,', 'fallbackMove, rootPriors, timeMs, minimumImprovement,');
derived = replace(derived, '    let resolvedRootPriors = this.rootPriors;\n    const prior = point => resolvedRootPriors?.get(key(point)) ?? 0;',
  '    const prior = point => this.rootPriors?.get(key(point)) ?? 0;');
derived = replace(derived, `      // This point is reached only after policyActions has collected ALL roots.
      // No incomplete root set can manufacture normalized model probabilities.
      if (this.rootPriorResolver) {
        const resolved = this.rootPriorResolver({ source, engine, roots, fallback });
        resolvedRootPriors = resolved.rootPriors;
        fallback = resolved.fallback;
      }
`, '');
assert.equal(derived.replaceAll('from "../../web前端/', 'from "./'), native);
const pinned = report.pinnedInputs, data = {};
for (const [key, path] of Object.entries({ probes: pinned.probesPath, fixtures: pinned.fixturesPath, asset: pinned.assetPath })) {
  data[key] = await read(path); assert.equal(sha(data[key]), pinned.hashes[key]);
}
assert.equal(pinned.hashes.asset, '34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a');
const probes = JSON.parse(data.probes), fixtures = JSON.parse(data.fixtures);
assert.equal(resolve(probes.asset_path), pinned.assetPath); assert.equal(probes.spec.asset_sha256, pinned.hashes.asset);
assert.equal(fixtures.length, 12);
const names = [];
for (const players of [3,4,5,6]) names.push(`p${players}-complete-phases-0-1`, `p${players}-fixed-work-12-24`,
  `p${players}-partial-root-keeps-original-argmax-with-explicit-logit`);
for (const row of fixtures) names.push(`late-p${row.state.playerCount}-turn${row.state.turnCount}-complete-roots`);
names.push('synthetic-rounded-tie-exact-complete-phase', 'synthetic-underflow-exact-complete-phase',
  'stale-history-rejected', 'stale-spec-rejected', 'stale-evaluate-rejected');
assert.deepEqual(report.rows.map(row => row.name), names); assert.equal(new Set(names).size, 29);
for (const row of report.rows) assert.equal(row.pass, true);
const late = report.rows.filter(row => row.name.startsWith('late-'));
assert.equal(late.length, 12);
for (const row of late) { assert.equal(row.completedPhases, 0); assert.equal(row.comparisons, 0); assert.equal(row.size, 15); }
for (const row of report.rows.filter(row => 'roots' in row)) {
  assert.equal(row.rootOrderAndPriorsExact, true); assert(Number.isInteger(row.roots) && row.roots > 0);
  assert(Number.isInteger(row.comparisons) && row.comparisons >= 0);
}
for (const row of report.rows.filter(row => row.name.includes('complete-phases-0-1'))) assert.equal(row.completedPhases, 2);
for (const row of report.rows.filter(row => row.name.startsWith('synthetic-'))) assert.equal(row.completedPhases, 1);
for (const [path, hash] of Object.entries(hashes)) assert.equal(sha(await readFile(resolve(ROOT, path))), hash, 'Audit input drift');
const result = { schema: 'lifeline-lazy-rollout-independent-audit-v1', status: 'PASS_REVERSE_DERIVATION_AND_RECEIPT_AUDIT',
  command: [process.execPath, ...process.argv.slice(1)], auditorSha256: sha(await readFile(SELF)), evidenceHashes: hashes,
  sourcesChecked: Object.keys(report.sourceHashes).length, pinnedInputsChecked: 3, checks: 29,
  observed: { completeSmallPhasesCases: 4, fixedWork1500Cases: 4, partialRootCases: 4,
    largeRootCollectionCases: 12, syntheticTieAndUnderflowCases: 2, staleIdentityCases: 3,
    completeRootComparisons: report.rows.reduce((n,row) => n + (row.comparisons ?? 0), 0), verifierElapsedMs: report.elapsedMs },
  reviewedContract: ['Optional initialPositions is removed and appended once before JSON identity comparison.',
    'Exact original actionIndex order determines the complete placement softmax; PASS is excluded.',
    'Resolver runs after complete root collection and before prior ordering; partial roots retain the original argmax as an explicit logit.',
    'All meaningful rollout statistics and comparison traces are asserted equal under fixed work.'],
  limits: ['Existing execution evidence only; this audit does not repeat a model or search.',
    'The 12 large cases cover complete root collection, not complete rollout phases or strength.',
    'Resolver-specific empty placement set/PASS normalization has not been executed by these 29 checks; the earlier argmax helper tested no-legal placements.',
    'No timing, all-state correctness, strength, production admission or integration claim.'] };
assert(process.argv[2], 'Fresh output path required');
await writeFile(resolve(process.argv[2]), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: result.status, sources: result.sourcesChecked, checks: result.checks, observed: result.observed }));
