// Short, separately authorized engineering check; never a strength/admission claim.
// No model, engine, or search module is imported until the pinned window is active.
import { createHash } from 'node:crypto';
import { readFile, open, lstat } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const check = (ok, message) => { if (!ok) throw Error(message); };
const hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const parse = bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
const abs = x => typeof x === 'string' && isAbsolute(x);
const argv = process.argv.slice(2), opts = {};
for (let i = 0; i < argv.length; i++) {
  const key = argv[i];
  check(['--plan', '--plan-sha', '--window', '--window-sha', '--output', '--check-static'].includes(key)
    && !Object.hasOwn(opts, key), `Invalid or duplicate argument ${key}`);
  if (key === '--check-static') opts[key] = true;
  else { check(i + 1 < argv.length && !argv[i + 1].startsWith('--'), `Missing value for ${key}`); opts[key] = argv[++i]; }
}
check(['--plan', '--window', '--output'].every(k => abs(opts[k]))
  && /\.json$/i.test(opts['--output'] ?? '') && ['--plan-sha', '--window-sha'].every(k => hex(opts[k])),
  'Expected --plan ABS --plan-sha SHA --window ABS --window-sha SHA --output ABS_NEW_JSON');
check(new Set([opts['--plan'], opts['--window'], opts['--output']].map(x => resolve(x).toLowerCase())).size === 3,
  'Plan, window, and output must be distinct');
try { await lstat(opts['--output']); throw Error('Output already exists'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const [planRaw, windowRaw] = await Promise.all([readFile(opts['--plan']), readFile(opts['--window'])]);
check(sha(planRaw) === opts['--plan-sha'] && sha(windowRaw) === opts['--window-sha'], 'Plan or window raw SHA-256 mismatch');
const plan = parse(planRaw), window = parse(windowRaw);
check(window?.schema === 'lifeline-authorized-compute-window-v1'
  && Number.isSafeInteger(window.start_epoch_ms) && Number.isSafeInteger(window.deadline_epoch_ms)
  && window.start_epoch_ms < window.deadline_epoch_ms
  && window.max_wall_ms === window.deadline_epoch_ms - window.start_epoch_ms
  && typeof window.scope === 'string' && window.scope.length > 0, 'Invalid compute window');
const deadline = window.deadline_epoch_ms;
const active = () => Date.now() >= window.start_epoch_ms && Date.now() < deadline;
const requireActive = (reserve = 0) => check(active() && Date.now() + reserve < deadline, 'Authorized window expired or insufficient');
if (!opts['--check-static']) requireActive(); // reject expired windows before any model/engine import
const selection = plan?.selection, profile = plan?.searchProfile;
check(plan?.schema === 'lifeline-native-pv-v2-live-check-plan-v1' && plan.windowSha256 === opts['--window-sha']
  && abs(plan.candidatePath) && abs(plan.preparedPath) && hex(plan.candidateSha256) && hex(plan.preparedSha256)
  && Array.isArray(plan.unitIndices) && plan.unitIndices.length >= 1 && plan.unitIndices.length <= 3
  && new Set(plan.unitIndices).size === plan.unitIndices.length
  && plan.unitIndices.every(x => Number.isSafeInteger(x) && x >= 0), 'Invalid plan or window binding');
check(selection && hex(selection.identity) && hex(selection.embeddedBodySha256)
  && [5, 11].includes(selection.size) && typeof selection.testOnly === 'boolean'
  && selection.testOnly === (selection.size === 5) && Number.isSafeInteger(selection.step) && selection.step > 0
  && ['head_only', 'joint'].includes(selection.mode), 'Invalid selection');
const keys = ['strategy', 'candidatePath', 'candidateSha256', 'testOnly', 'timeLimitMs', 'searchTimeMs',
  'maxSimulations', 'maxNodes', 'maxDepth', 'cPuct', 'priorMix', 'proofTimeMs'];
check(profile && Object.keys(profile).length === keys.length && keys.every(k => Object.hasOwn(profile, k))
  && profile.strategy === 'native-pv-puct-v1' && profile.candidatePath === plan.candidatePath
  && profile.candidateSha256 === plan.candidateSha256 && profile.testOnly === selection.testOnly
  && profile.timeLimitMs === 10000 && profile.searchTimeMs === 7500 && [16, 32].includes(profile.maxSimulations)
  && Number.isInteger(profile.maxNodes) && profile.maxNodes >= 1 && profile.maxNodes <= 10000
  && Number.isInteger(profile.maxDepth) && profile.maxDepth >= 1 && profile.maxDepth <= 1000
  && Number.isFinite(profile.cPuct) && profile.cPuct > 0 && profile.cPuct <= 100
  && Number.isFinite(profile.priorMix) && profile.priorMix >= 0 && profile.priorMix <= 1
  && profile.proofTimeMs === 0, 'Invalid bounded search profile');
check(window.scope.includes('native-pv-v2-live-parity'), 'Window does not authorize native-pv-v2-live-parity');
if (opts['--check-static']) {
  console.log(JSON.stringify({ status: 'STATIC_METADATA_VALID', window_active: active(),
    scope: 'Plan/window metadata only; no candidate, prepared input, engine, or scores read' }));
  process.exit(0);
}

// Reserve exclusive output after the gate. Failures are recorded, never overwritten.
requireActive();
const output = await open(opts['--output'], 'wx');
const report = { schema: 'lifeline-native-pv-v2-live-check-result-v1', status: 'FAILED',
  plan_sha256: opts['--plan-sha'], window_sha256: opts['--window-sha'], deadline_epoch_ms: deadline,
  candidate_sha256: plan.candidateSha256, prepared_sha256: plan.preparedSha256,
  requested_indices: plan.unitIndices, max_simulations: profile.maxSimulations, units: [],
  scope: 'Short engineering check only; raw pin is not fit authentication, strength, or product admission.' };
let session;
try {
  requireActive();
  const [candidateRaw, preparedRaw] = await Promise.all([readFile(plan.candidatePath), readFile(plan.preparedPath)]);
  requireActive();
  check(sha(candidateRaw) === plan.candidateSha256 && sha(preparedRaw) === plan.preparedSha256, 'Candidate or prepared raw SHA-256 mismatch');
  const prepared = parse(preparedRaw);
  check(Array.isArray(prepared.units) && plan.unitIndices.every(i => prepared.units[i]?.observation && prepared.units[i]?.state),
    'Missing prepared observation or state');
  requireActive();
  const [{ parsePythonCandidateEnvelope }, v1, v2, { engineFromTrainingState }, a1, a2] = await Promise.all([
    import('./python-candidate-envelope-v1.mjs'), import('./native-policy-value-trained-inference-v1.mjs'),
    import('./native-policy-value-trained-inference-v2.mjs'), import('./defensive-training-data-v1.mjs'),
    import('./native-pv-arena-adapter-v1.mjs'), import('./native-pv-arena-adapter-v2.mjs')
  ]);
  requireActive();
  const bytes = new Uint8Array(candidateRaw), envelope = parsePythonCandidateEnvelope(bytes, plan.candidateSha256);
  check(envelope.embedded_body_sha256 === selection.embeddedBodySha256, 'Embedded body pin mismatch');
  requireActive();
  const ref1 = await v1.createPinnedTrainedNativePolicyValueReference(bytes, plan.candidateSha256);
  requireActive();
  const ref2 = await v2.createPinnedTrainedNativePolicyValueReferenceV2(bytes, plan.candidateSha256);
  requireActive();
  for (const ref of [ref1, ref2]) check(ref.metadata.identity === selection.identity && ref.metadata.size === selection.size
    && ref.metadata.test_only === selection.testOnly && ref.metadata.step === selection.step
    && ref.metadata.mode === selection.mode, 'Reference selection mismatch');
  const selected = { ...selection, candidatePath: resolve(plan.candidatePath), candidateSha256: plan.candidateSha256 };
  const assets = { byProfile: { 0: selected } };
  session = a2.createNativePvAdapterSessionV2(profile, selected);
  let incomplete = false, mismatch = false;
  for (const [ordinal, index] of plan.unitIndices.entries()) {
    const unitStart = performance.now();
    const unit = prepared.units[index], row = { index, ordinal, phase: ordinal === 0 ? 'cold' : 'warm' };
    report.units.push(row);
    requireActive(); const score1 = ref1.scores(unit.observation); requireActive();
    const score2 = ref2.scores(unit.observation); requireActive();
    row.numeric_exact = ['logits', 'probabilities', 'value'].every(k => isDeepStrictEqual(score1[k], score2[k]));
    if (!row.numeric_exact) { row.result = 'NUMERICAL_MISMATCH'; mismatch = true; break; }
    requireActive(10100); const t1 = performance.now();
    const game1 = engineFromTrainingState(unit.state); requireActive(10100);
    const d1 = await a1.nativePvDecision(game1, profile, 0, `v1-${index}`, 10000, t1, assets);
    row.v1_wall_ms = performance.now() - t1; requireActive();
    requireActive(10100); const t2 = performance.now();
    const game2 = engineFromTrainingState(unit.state); requireActive(10100);
    const d2 = await session.decide(game2, `v2-${index}`, { started: t2, timeoutMs: 10000 });
    row.v2_wall_ms = performance.now() - t2; requireActive();
    row.unit_wall_ms = performance.now() - unitStart;
    row.v1_status = d1.status; row.v2_status = d2.status;
    row.v1_simulations = d1.searchStats?.budget?.simulations ?? null;
    row.v2_simulations = d2.searchStats?.budget?.simulations ?? null;
    row.v2_transport = d2.transport ?? null;
    const usable = d1.status === 'action' && d2.status === 'action';
    const summary = d => ({ selected_index: d.workerEvidence.search.selected_index,
      selected_action: d.workerEvidence.search.selected_action,
      roots: d.workerEvidence.search.roots.map(({ index: i, prior, visits, valueSum }) => ({ index: i, prior, visits, valueSum })) });
    if (d1.status === 'action') row.v1_search = summary(d1);
    if (d2.status === 'action') row.v2_search = summary(d2);
    if (!usable && [d1.status, d2.status].some(x => !['action', 'timeout'].includes(x))) {
      row.result = 'ADAPTER_ERROR'; row.details = [d1.detail ?? null, d2.detail ?? null]; mismatch = true; break;
    }
    if (!usable || row.v1_simulations !== profile.maxSimulations || row.v2_simulations !== profile.maxSimulations) {
      row.result = 'INCOMPLETE_FIXED_SIM_SCOPE'; incomplete = true;
      if (!usable) break; // a timed-out persistent session is closed
      continue;
    }
    row.search_exact = isDeepStrictEqual(row.v1_search, row.v2_search);
    row.result = row.search_exact && row.numeric_exact ? 'EXACT_FIXED_SIM_MATCH' : 'MISMATCH';
    if (!row.search_exact) mismatch = true;
  }
  report.status = mismatch ? 'MISMATCH' : incomplete ? 'INCOMPLETE_FIXED_SIM_SCOPE' : 'EXACT_FIXED_SIM_MATCH';
  requireActive();
} catch (error) { report.status = 'FAILED'; report.error = String(error.message); }
finally {
  if (session) await session.close();
  report.finished_epoch_ms = Date.now();
  await output.writeFile(JSON.stringify(report, null, 2) + '\n');
  await output.close();
}
console.log(JSON.stringify({ status: report.status, output: opts['--output'] }));
if (report.status !== 'EXACT_FIXED_SIM_MATCH') process.exitCode = 1;
