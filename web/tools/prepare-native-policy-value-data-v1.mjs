import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { mkdir, open, readFile, readdir, realpath, rename, stat, link, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { prepareNativePolicyValueTargetUnits } from './native-policy-value-target-unit-v1.mjs';

const self = fileURLToPath(import.meta.url), repo = resolve(dirname(self), '../..');
const sha = value => createHash('sha256').update(value).digest('hex');
const digest = value => sha(JSON.stringify(value));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const norm = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const inside = (path, parent) => norm(path).startsWith(norm(parent) + sep);
const seal = body => ({ ...body, integrity: digest(body) });
function unseal(value) {
  check(value && typeof value === 'object' && !Array.isArray(value), 'Invalid sealed object');
  const { integrity, ...body } = value;
  check(integrity === digest(body), 'Invalid integrity seal');
  return body;
}
async function optional(path) {
  try { return await readFile(path); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
async function atomic(path, value) {
  const temp = `${path}.${randomUUID()}.tmp`, bytes = Buffer.from(JSON.stringify(value) + '\n');
  const file = await open(temp, 'wx');
  try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
  await rename(temp, path);
  return sha(bytes);
}
async function lease(runRoot) {
  const server = createServer(socket => socket.destroy());
  const port = 15000 + parseInt(sha(norm(runRoot)).slice(0, 8), 16) % 5000;
  await new Promise((done, fail) => {
    server.once('error', fail); server.listen({ host: '127.0.0.1', port, exclusive: true }, done);
  });
  return server;
}
async function sourceClosure(entry = self) {
  const seen = new Set(), queue = [entry], packages = new Set(), builtins = new Set();
  while (queue.length) {
    const path = resolve(queue.pop());
    if (seen.has(path)) continue;
    check(inside(path, repo), 'Source import outside repository');
    seen.add(path);
    const text = await readFile(path, 'utf8');
    check(!/\bimport\s*\((?!\s*["'])/.test(text), 'Nonliteral dynamic import is unsupported');
    const pattern = /\b(?:import|export)\s+(?:[^;"']*?\s+from\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/gs;
    for (const match of text.matchAll(pattern)) {
      const specifier = match[1] ?? match[2];
      if (specifier.startsWith('node:')) { builtins.add(specifier); continue; }
      check(specifier.startsWith('.'), 'Unpinned external package');
      const url = new URL(specifier, pathToFileURL(path)); url.search = ''; url.hash = '';
      queue.push(fileURLToPath(url));
    }
    for (let directory = dirname(path); directory === repo || inside(directory, repo); directory = dirname(directory)) {
      const candidate = resolve(directory, 'package.json');
      try { if ((await stat(candidate)).isFile()) packages.add(candidate); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      if (directory === repo) break;
    }
  }
  const files = [...new Set([...seen, ...packages, process.execPath])].sort();
  const hashes = {};
  for (const file of files) hashes[file] = sha(await readFile(file));
  return { hashes, modules: [...seen].sort(), builtins: [...builtins].sort(), node_version: process.version };
}
async function verifySourceClosure(closure) {
  for (const [path, hash] of Object.entries(closure.hashes))
    check(sha(await readFile(path)) === hash, `Source or runtime drift: ${path}`);
}
const canonical = value => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const localName = path => relative(repo, path).split(sep).join('/');
const unitName = index => `${String(index).padStart(8, '0')}.json`;
const label = x => typeof x === 'string' && /^[-a-zA-Z0-9_]{1,100}$/.test(x);
const sameTerminalSelection = (a, b) => Object.hasOwn(a, 'terminal_decision_indices') === Object.hasOwn(b, 'terminal_decision_indices')
  && (!Object.hasOwn(a, 'terminal_decision_indices')
    || JSON.stringify(a.terminal_decision_indices) === JSON.stringify(b.terminal_decision_indices));
async function physicalFile(root, relativePath) {
  check(typeof relativePath === 'string' && relativePath.length > 0 && !isAbsolute(relativePath)
    && !relativePath.includes('\\') && relativePath.split('/').every(p => p && p !== '.' && p !== '..'),
  'Invalid relative input path');
  const path = resolve(root, relativePath);
  const info = await stat(path);
  check(inside(path, root) && norm(await realpath(path)) === norm(path) && info.isFile() && info.nlink === 1,
    'Input must be a physical file inside dataset root');
  return path;
}
export async function nativeTargetSourceHashes() {
  const entry = resolve(repo, 'web/tools/native-policy-value-target-unit-v1.mjs');
  const closure = await sourceClosure(entry), output = {};
  for (const path of closure.modules) output[localName(path)] = closure.hashes[path];
  return Object.fromEntries(Object.entries(output).sort(([a], [b]) => a.localeCompare(b)));
}
async function isolateTemps(dir, quarantine, prepared = false) {
  for (const name of await readdir(dir)) {
    const owned = prepared ? /^[0-9]{8}\.json\.[0-9a-f-]{36}\.tmp$/
      : /^(?:prepare-checkpoint|prepare-progress|prepared-index)\.json\.[0-9a-f-]{36}\.tmp$/;
    if (!owned.test(name)) continue;
    await rename(resolve(dir, name), resolve(quarantine, `${randomUUID()}-${name}`));
  }
}
async function writeExclusiveAtomic(path, value) {
  const temp = `${path}.${randomUUID()}.tmp`, raw = Buffer.from(JSON.stringify(value) + '\n');
  const file = await open(temp, 'wx');
  try { await file.writeFile(raw); await file.sync(); } finally { await file.close(); }
  await link(temp, path); // no replacement; a crash before unlink leaves a harmless temporary link
  await unlink(temp);
  return sha(raw);
}
function validateManifest(m, sources) {
  check(m && m.schema === 'lifeline-native-policy-value-dataset-v1'
    && m.status === 'FROZEN_DATA_NOT_TRAINED' && typeof m.test_only === 'boolean'
    && m.domain && [5, 11].includes(m.domain.gridSize)
    && (m.test_only ? m.domain.gridSize === 5 : m.domain.gridSize === 11)
    && m.domain.playerCount === 2 && m.domain.boardShape === 'triangle'
    && m.domain.rulesVersion === 'territory-v3' && m.domain.rootMode === 'classic'
    && m.domain.rootRulesVersion === 'root-v1' && m.domain.protectionRule === 'duel-first-unprotected-v1'
    && JSON.stringify(canonical(m.source_hashes)) === JSON.stringify(canonical(sources))
    && Array.isArray(m.records) && m.records.length > 0 && Array.isArray(m.shared_initial_states)
    && m.shared_initial_states.every(hex) && new Set(m.shared_initial_states).size === m.shared_initial_states.length,
  'Invalid manifest, domain or source closure');
  const ids = new Set(), groupSplits = new Map(), openingSplits = new Map(), rawSplits = new Map(), states = new Map();
  for (const row of m.records) {
    check(row && label(row.id) && !ids.has(row.id) && ['train', 'validation'].includes(row.split)
      && label(row.game_group) && label(row.opening_group)
      && ['native_terminal_value', 'native_immediate_win_proof-v1', 'native_search_policy-v1'].includes(row.kind)
      && row.trajectory && typeof row.trajectory.path === 'string' && hex(row.trajectory.sha256)
      && (row.kind === 'native_immediate_win_proof-v1'
        ? row.proof && typeof row.proof.path === 'string' && hex(row.proof.sha256) : row.proof === undefined)
      && (row.kind === 'native_search_policy-v1'
        ? row.search && typeof row.search.path === 'string' && hex(row.search.sha256) : row.search === undefined)
      && (!Object.hasOwn(row, 'terminal_decision_indices') || (row.kind === 'native_terminal_value'
        && Array.isArray(row.terminal_decision_indices) && row.terminal_decision_indices.length > 0
        && row.terminal_decision_indices.every((value, i, values) => Number.isSafeInteger(value)
          && value >= 0 && (i === 0 || value > values[i - 1]))))
      && Array.isArray(row.states), 'Invalid manifest record');
    if (Object.hasOwn(row, 'terminal_decision_indices'))
      check(JSON.stringify(row.states.map(state => state?.decision_index)) === JSON.stringify(row.terminal_decision_indices),
        'Terminal decision selection does not match declared states');
    ids.add(row.id);
    for (const [map, key] of [[groupSplits, row.game_group], [openingSplits, row.opening_group], [rawSplits, row.trajectory.sha256]]) {
      check(!map.has(key) || map.get(key) === row.split, 'Group or trajectory spans splits'); map.set(key, row.split);
    }
    let previous = -1;
    for (const state of row.states) {
      check(state && Number.isSafeInteger(state.decision_index) && state.decision_index > previous
        && hex(state.source_state_sha256) && ['BLACK', 'WHITE'].includes(state.actor), 'Invalid declared state');
      previous = state.decision_index;
      const prior = states.get(state.source_state_sha256);
      if (prior) {
        if (!prior.splits.has(row.split)) check(m.shared_initial_states.includes(state.source_state_sha256)
          && prior.all_initial && state.decision_index === 0, 'Cross-split state outside shared initial exception');
        prior.splits.add(row.split); prior.all_initial &&= state.decision_index === 0;
      } else states.set(state.source_state_sha256, { splits: new Set([row.split]), all_initial: state.decision_index === 0 });
    }
  }
}
function validatePrepared(record, unit, manifest, initialHash) {
  check(unit && unit.target_kind === record.kind && unit.test_only === manifest.test_only && unit.runtime_admitted === false
    && unit.trajectory_sha256 === record.trajectory.sha256
    && (record.kind !== 'native_immediate_win_proof-v1' || unit.proof_sha256 === record.proof.sha256)
    && (record.kind !== 'native_search_policy-v1' || unit.search_sha256 === record.search.sha256)
    && unit.state && unit.state.currentPlayer === unit.actor && unit.observation
    && JSON.stringify(unit.legal_mask) === JSON.stringify(unit.observation.legal)
    && digest(unit.state) === unit.source_state_sha256, 'Invalid prepared target unit');
  if (unit.source_state_sha256 === initialHash)
    check(unit.decision_index === 0, 'Genesis exception applies only to decision zero');
  if (record.kind === 'native_terminal_value') {
    check(unit.value_mask === true && [-1, 0, 1].includes(unit.value_target)
      && unit.policy_mask === false && unit.policy_target === null, 'Invalid terminal value target');
  } else if (record.kind === 'native_immediate_win_proof-v1') {
    check(unit.value_mask === true && unit.value_target === 1 && unit.policy_mask === true
      && Array.isArray(unit.policy_target), 'Invalid immediate proof target');
  } else {
    const target = unit.policy_target, search = unit.search_target;
    check(unit.policy_mask === true && Array.isArray(target) && target.length === unit.legal_mask.length
      && target.every((value, i) => Number.isFinite(value) && value >= 0 && (unit.legal_mask[i] || value === 0))
      && Math.abs(target.reduce((sum, value) => sum + value, 0) - 1) < 1e-6
      && typeof unit.value_mask === 'boolean' && (unit.value_mask ? [-1, 0, 1].includes(unit.value_target) : unit.value_target === null)
      && search?.method === 'root_visits_temperature_1' && search.approximate === true
      && Number.isSafeInteger(search.total_visits) && search.total_visits > 0
      && Array.isArray(search.roots) && search.roots.length === unit.legal_mask.filter(Boolean).length
      && search.roots.every((root, i) => root.index === unit.legal_mask.flatMap((allowed, j) => allowed ? [j] : [])[i]
        && Number.isSafeInteger(root.visits) && root.visits > 0
        && target[root.index] === root.visits / search.total_visits)
      && search.roots.reduce((sum, root) => sum + root.visits, 0) === search.total_visits,
    'Invalid approximate search target');
  }
}
function addStates(stateMap, manifest, record, units, initialHash) {
  check(units.length === record.states.length, 'Prepared state count differs from manifest');
  for (let i = 0; i < units.length; i++) {
    const unit = units[i], expected = record.states[i];
    validatePrepared(record, unit, manifest, initialHash);
    check(unit.decision_index === expected.decision_index && unit.source_state_sha256 === expected.source_state_sha256
      && unit.actor === expected.actor, 'Prepared state identity differs from manifest');
    const identity = digest(canonical(unit.state)), prior = stateMap.get(identity);
    const shareable = manifest.shared_initial_states.includes(unit.source_state_sha256)
      && unit.decision_index === 0 && unit.source_state_sha256 === initialHash;
    if (prior) {
      if (prior.splits.size > 1 || !prior.splits.has(record.split)) check(shareable && prior.shareable,
        'Cross-split canonical state outside shared initial exception');
      prior.splits.add(record.split); prior.units++; prior.bySplit[record.split]++;
      prior.shareable &&= shareable;
    } else stateMap.set(identity, { splits: new Set([record.split]), units: 1,
      bySplit: { train: Number(record.split === 'train'), validation: Number(record.split === 'validation') }, shareable });
  }
}
function safeOptions(options) {
  const allowed = ['datasetRoot', 'manifestPath', 'expectedManifestSha256', 'runRoot', 'resume',
    'deadlineEpochMs', 'maxNewUnits', 'faultAfterUnit', 'faultAfterTemp'];
  check(options && typeof options === 'object' && !Array.isArray(options)
    && Object.keys(options).every(k => allowed.includes(k))
    && [options.datasetRoot, options.manifestPath, options.runRoot].every(isAbsolute)
    && hex(options.expectedManifestSha256) && typeof options.resume === 'boolean'
    && Number.isSafeInteger(options.deadlineEpochMs) && options.deadlineEpochMs > 0
    && Number.isSafeInteger(options.maxNewUnits) && options.maxNewUnits >= 0
    && (options.faultAfterUnit === undefined || typeof options.faultAfterUnit === 'boolean')
    && (options.faultAfterTemp === undefined || typeof options.faultAfterTemp === 'boolean'), 'Invalid preparation options');
}
export async function prepareNativePolicyValueDataset(options) {
  safeOptions(options);
  const { expectedManifestSha256, resume, deadlineEpochMs, maxNewUnits } = options;
  const datasetRoot = resolve(options.datasetRoot), runRoot = resolve(options.runRoot);
  check(norm(await realpath(datasetRoot)) === norm(datasetRoot), 'Dataset root must be physical');
  check(!inside(runRoot, datasetRoot) && !inside(datasetRoot, runRoot) && norm(runRoot) !== norm(datasetRoot),
    'Dataset and run roots must be separate');
  const manifestPath = resolve(options.manifestPath);
  const manifestStat = await stat(manifestPath);
  check(inside(manifestPath, datasetRoot) && norm(await realpath(manifestPath)) === norm(manifestPath)
    && manifestStat.isFile() && manifestStat.nlink === 1,
    'Manifest must be a physical file inside dataset root');
  const manifestRaw = await readFile(manifestPath);
  check(sha(manifestRaw) === expectedManifestSha256, 'Manifest byte hash mismatch');
  const manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestRaw));
  // The caller must provide a deadline authorized for this run; it is part
  // of identity and cannot be extended by resuming an existing run.
  check(manifest.test_only === true || (!options.faultAfterUnit && !options.faultAfterTemp),
    'Fault injection requires explicit test-only manifest');
  const sourceHashes = await nativeTargetSourceHashes(), closure = await sourceClosure();
  validateManifest(manifest, sourceHashes);
  const inputs = [];
  for (const record of manifest.records) {
    const trajectoryPath = await physicalFile(datasetRoot, record.trajectory.path);
    const trajectoryRaw = await readFile(trajectoryPath);
    check(sha(trajectoryRaw) === record.trajectory.sha256, 'Trajectory byte hash mismatch');
    const trajectory = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(trajectoryRaw));
    check(trajectory?.schema === 'lifeline-native-terminal-trajectory-v1' && trajectory.settings
      && Object.entries(manifest.domain).every(([key, value]) => trajectory.settings[key] === value)
      && Array.isArray(trajectory.actions)
      && trajectory.initial_state && hex(trajectory.initial_state_sha256)
      && digest(trajectory.initial_state) === trajectory.initial_state_sha256, 'Trajectory domain/genesis identity mismatch');
    if (Object.hasOwn(record, 'terminal_decision_indices'))
      check(trajectory.result?.kind === 'natural_terminal'
        && record.terminal_decision_indices.every(index => index < trajectory.actions.length),
      'Terminal decision selection outside a natural terminal trajectory');
    let proofPath = null, searchPath = null;
    if (record.kind === 'native_immediate_win_proof-v1') {
      proofPath = await physicalFile(datasetRoot, record.proof.path);
      check(sha(await readFile(proofPath)) === record.proof.sha256, 'Proof byte hash mismatch');
    }
    if (record.kind === 'native_search_policy-v1') {
      searchPath = await physicalFile(datasetRoot, record.search.path);
      check(sha(await readFile(searchPath)) === record.search.sha256, 'Search byte hash mismatch');
    }
    for (const state of record.states) {
      if (manifest.shared_initial_states.includes(state.source_state_sha256))
        check(state.decision_index === 0 && state.source_state_sha256 === trajectory.initial_state_sha256,
          'Declared shared state is not this trajectory genesis');
    }
    inputs.push({ trajectoryPath, proofPath, searchPath, initialHash: trajectory.initial_state_sha256 });
  }
  async function verifyFrozen() {
    await verifySourceClosure(closure);
    check(norm(await realpath(manifestPath)) === norm(manifestPath) && (await stat(manifestPath)).nlink === 1
      && sha(await readFile(manifestPath)) === expectedManifestSha256, 'Manifest drift');
    for (let i = 0; i < manifest.records.length; i++) {
      const row = manifest.records[i], input = inputs[i];
      check(norm(await realpath(input.trajectoryPath)) === norm(input.trajectoryPath) && (await stat(input.trajectoryPath)).nlink === 1
        && sha(await readFile(input.trajectoryPath)) === row.trajectory.sha256, 'Trajectory source drift');
      if (input.proofPath) check(norm(await realpath(input.proofPath)) === norm(input.proofPath) && (await stat(input.proofPath)).nlink === 1
        && sha(await readFile(input.proofPath)) === row.proof.sha256, 'Proof source drift');
      if (input.searchPath) check(norm(await realpath(input.searchPath)) === norm(input.searchPath) && (await stat(input.searchPath)).nlink === 1
        && sha(await readFile(input.searchPath)) === row.search.sha256, 'Search source drift');
    }
  }
  // The supervisor may already own the root. Existing component evidence is
  // checked below; unrelated host metadata is left untouched.
  await mkdir(runRoot, { recursive: true });
  check(norm(await realpath(runRoot)) === norm(runRoot), 'Run root must be physical');
  const guard = await lease(runRoot);
  try {
    const preparedDir = resolve(runRoot, 'prepared'), quarantine = resolve(runRoot, 'quarantine');
    await mkdir(preparedDir, { recursive: true }); await mkdir(quarantine, { recursive: true });
    check(norm(await realpath(preparedDir)) === norm(preparedDir) && norm(await realpath(quarantine)) === norm(quarantine),
      'Run subdirectory redirected');
    const cpPath = resolve(runRoot, 'prepare-checkpoint.json'), progressPath = resolve(runRoot, 'prepare-progress.json');
    const identity = digest({ schema: 'native-policy-value-preparation-identity-v1',
      manifest_sha256: expectedManifestSha256, dataset_root: datasetRoot, source_closure: closure,
      node_version: process.version, deadline_epoch_ms: deadlineEpochMs });
    const cpRaw = await optional(cpPath);
    check(resume || !cpRaw, 'Existing checkpoint requires resume');
    const cp = cpRaw ? unseal(JSON.parse(cpRaw))
      : { schema: 'native-policy-value-preparation-checkpoint-v1', identity, completed: [] };
    check(cp.schema === 'native-policy-value-preparation-checkpoint-v1' && cp.identity === identity
      && Array.isArray(cp.completed) && cp.completed.length <= manifest.records.length, 'Checkpoint identity or sequence mismatch');
    check(!await optional(resolve(runRoot, 'prepared-index.json')) || cp.completed.length === manifest.records.length,
      'Prepared index exists before all records were committed');
    if (!cpRaw) {
      const evidence = /^(?:prepare-progress|progress|prepared-index|native-pv-checkpoint|candidate|fit-receipt)(?:[.-]|$)/;
      const rootNames = await readdir(runRoot);
      check((await readdir(preparedDir)).length === 0 && !rootNames.some(name => evidence.test(name)),
        'Missing checkpoint with existing preparation or training evidence');
      for (const name of rootNames.filter(name => /^prepare-checkpoint\.json\.[0-9a-f-]{36}\.tmp$/.test(name))) {
        let pending = null;
        try { pending = JSON.parse(await readFile(resolve(runRoot, name))); } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
        if (pending) {
          const body = unseal(pending);
          check(body.schema === 'native-policy-value-preparation-checkpoint-v1' && body.identity === identity
            && Array.isArray(body.completed) && body.completed.length === 0,
          'Uncommitted checkpoint conflicts with current identity or progress');
        }
      }
      await atomic(cpPath, seal(cp));
    }
    await isolateTemps(runRoot, quarantine); await isolateTemps(preparedDir, quarantine, true);
    let progressRaw = await optional(progressPath), progress = progressRaw ? unseal(JSON.parse(progressRaw)) : null;
    if (progress) check(progress.schema === 'native-policy-value-preparation-progress-v1' && progress.identity === identity
      && Number.isSafeInteger(progress.completed_records) && progress.completed_records >= 0
      && progress.completed_records <= cp.completed.length, 'Invalid preparation progress');
    const saveProgress = async status => {
      const body = { schema: 'native-policy-value-preparation-progress-v1', identity, status,
        completed_records: cp.completed.length, total_records: manifest.records.length };
      await atomic(progressPath, seal(body)); progress = body;
    };
    const stateMap = new Map(), indexRows = [];
    async function readPrepared(index, expectedHash) {
      const record = manifest.records[index], input = inputs[index], name = unitName(index);
      const raw = await readFile(resolve(preparedDir, name)), hash = sha(raw), payload = JSON.parse(raw);
      check(!expectedHash || expectedHash === hash, 'Prepared record byte hash mismatch');
      check(payload.schema === 'lifeline-native-policy-value-prepared-record-v1' && payload.identity === identity
        && payload.index === index && payload.id === record.id && payload.split === record.split
        && payload.game_group === record.game_group && payload.opening_group === record.opening_group
        && payload.kind === record.kind && payload.trajectory_sha256 === record.trajectory.sha256
        && (payload.search_sha256 ?? null) === (record.search?.sha256 ?? null)
        && sameTerminalSelection(payload, record)
        && payload.proof_sha256 === (record.proof?.sha256 ?? null) && Array.isArray(payload.units),
      'Prepared record identity mismatch');
      addStates(stateMap, manifest, record, payload.units, input.initialHash);
      return { index, id: record.id, split: record.split, game_group: record.game_group,
        opening_group: record.opening_group, kind: record.kind, path: `prepared/${name}`,
        sha256: hash, unit_count: payload.units.length, trajectory_sha256: record.trajectory.sha256,
        proof_sha256: record.proof?.sha256 ?? null,
        ...(Object.hasOwn(record, 'terminal_decision_indices') ? { terminal_decision_indices: [...record.terminal_decision_indices] } : {}),
        ...(record.search ? { search_sha256: record.search.sha256 } : {}) };
    }
    for (let i = 0; i < cp.completed.length; i++) {
      const row = cp.completed[i];
      check(row.index === i && row.id === manifest.records[i].id && hex(row.sha256)
        && row.path === `prepared/${unitName(i)}`, 'Checkpoint is not an ordered record prefix');
      const checked = await readPrepared(i, row.sha256);
      check(JSON.stringify(checked) === JSON.stringify(row), 'Checkpoint record metadata mismatch');
      indexRows.push(checked);
    }
    const files = (await readdir(preparedDir)).sort();
    check(files.length <= cp.completed.length + 1 && files.every((name, i) => name === unitName(i))
      && files.length >= cp.completed.length, 'Unexpected, missing or out-of-order prepared records');
    const flag = async name => !!await optional(resolve(runRoot, name));
    const pauseStatus = async () => await flag('STOP') ? 'STOPPED' : await flag('PAUSE') ? 'PAUSED' : null;
    const exit = async status => { await saveProgress(status); return { status, identity, newRecords: 0,
      completedRecords: cp.completed.length, totalRecords: manifest.records.length, indexPath: null, indexSha256: null }; };
    const paused = await pauseStatus();
    if (paused) return await exit(paused);
    if (Date.now() >= deadlineEpochMs) return await exit('YIELDED_DEADLINE');
    await verifyFrozen();
    async function compute(index) {
      const record = manifest.records[index], input = inputs[index];
      const trajectoryBytes = new Uint8Array(await readFile(input.trajectoryPath));
      const args = { kind: record.kind, trajectoryBytes, trajectorySha256: record.trajectory.sha256, testOnly: manifest.test_only };
      if (Object.hasOwn(record, 'terminal_decision_indices')) args.terminalDecisionIndices = [...record.terminal_decision_indices];
      if (input.proofPath) { args.proofBytes = new Uint8Array(await readFile(input.proofPath)); args.proofSha256 = record.proof.sha256; }
      if (input.searchPath) { args.searchBytes = new Uint8Array(await readFile(input.searchPath)); args.searchSha256 = record.search.sha256; }
      const output = await prepareNativePolicyValueTargetUnits(args);
      check(output.target_kind === record.kind && output.runtime_admitted === false
        && output.test_only === manifest.test_only && sameTerminalSelection(output, record), 'Unexpected target consumer output');
      return { schema: 'lifeline-native-policy-value-prepared-record-v1', identity, index,
        id: record.id, split: record.split, game_group: record.game_group, opening_group: record.opening_group,
        kind: record.kind, trajectory_sha256: record.trajectory.sha256, proof_sha256: record.proof?.sha256 ?? null,
        ...(Object.hasOwn(record, 'terminal_decision_indices') ? { terminal_decision_indices: [...record.terminal_decision_indices] } : {}),
        ...(record.search ? { search_sha256: record.search.sha256 } : {}),
        units: output.units };
    }
    let newRecords = 0;
    if (files.length === cp.completed.length + 1) {
      if (maxNewUnits === 0) return await exit('YIELDED');
      // Requalify the only possible complete orphan from source; never trust an
      // unindexed encoded/qualification artifact merely because it parses.
      const i = cp.completed.length, candidate = await compute(i);
      await verifyFrozen();
      const raw = await readFile(resolve(preparedDir, unitName(i)));
      check(raw.equals(Buffer.from(JSON.stringify(candidate) + '\n')), 'Unindexed orphan fails source requalification');
      check(Date.now() < deadlineEpochMs && !(await pauseStatus()), 'Stopped before orphan adoption');
      const row = await readPrepared(i, sha(raw));
      cp.completed.push(row); indexRows.push(row); newRecords++; await atomic(cpPath, seal(cp)); await saveProgress('RUNNING');
    }
    while (cp.completed.length < manifest.records.length) {
      const stop = await pauseStatus();
      if (stop) { await saveProgress(stop); return { status: stop, identity, newRecords, completedRecords: cp.completed.length,
        totalRecords: manifest.records.length, indexPath: null, indexSha256: null }; }
      if (newRecords >= maxNewUnits || Date.now() >= deadlineEpochMs) {
        await saveProgress('YIELDED');
        return { status: 'YIELDED', identity, newRecords, completedRecords: cp.completed.length,
          totalRecords: manifest.records.length, indexPath: null, indexSha256: null };
      }
      const i = cp.completed.length, candidate = await compute(i);
      await verifyFrozen();
      const stopAfter = await pauseStatus();
      if (stopAfter || Date.now() >= deadlineEpochMs) {
        const status = stopAfter ?? 'YIELDED_DEADLINE';
        await saveProgress(status); return { status, identity, newRecords, completedRecords: cp.completed.length,
          totalRecords: manifest.records.length, indexPath: null, indexSha256: null };
      }
      // Validate candidate and global split identity before persisting it.
      addStates(stateMap, manifest, manifest.records[i], candidate.units, inputs[i].initialHash);
      // readPrepared performs the same check when reopening; avoid double insert.
      stateMap.clear();
      for (let j = 0; j < indexRows.length; j++) await readPrepared(j, indexRows[j].sha256);
      const path = resolve(preparedDir, unitName(i));
      if (options.faultAfterTemp) {
        const file = await open(`${path}.${randomUUID()}.tmp`, 'wx');
        try { await file.writeFile('{'); await file.sync(); } finally { await file.close(); }
        throw new Error('Injected incomplete temporary record');
      }
      const hash = await writeExclusiveAtomic(path, candidate);
      if (options.faultAfterUnit) throw new Error('Injected interruption after record commit');
      const row = await readPrepared(i, hash);
      cp.completed.push(row); indexRows.push(row); newRecords++;
      await atomic(cpPath, seal(cp)); await saveProgress('RUNNING');
    }
    await verifyFrozen();
    const stop = await pauseStatus();
    if (stop || Date.now() >= deadlineEpochMs) {
      const status = stop ?? 'YIELDED_DEADLINE';
      await saveProgress(status); return { status, identity, newRecords, completedRecords: cp.completed.length,
        totalRecords: manifest.records.length, indexPath: null, indexSha256: null };
    }
    const shared = [...stateMap.values()].filter(item => item.splits.size > 1);
    const validationUnits = [...stateMap.values()].reduce((n, item) => n + item.bySplit.validation, 0);
    const sharedValidationUnits = shared.reduce((n, item) => n + item.bySplit.validation, 0);
    const split_audit = { shared_genesis_cross_split_states: shared.length,
      shared_genesis_cross_split_units: shared.reduce((n, item) => n + item.units, 0),
      validation_units: validationUnits, shared_genesis_validation_units: sharedValidationUnits,
      shared_genesis_validation_fraction: validationUnits ? sharedValidationUnits / validationUnits : null,
      same_split_duplicate_units: [...stateMap.values()].reduce((n, item) => n
        + Math.max(0, item.bySplit.train - 1) + Math.max(0, item.bySplit.validation - 1), 0),
      policy: 'Only explicit actual decision-zero genesis may overlap splits; primary validation must exclude it. Same-split repeats are retained and counted.' };
    const index = { schema: 'lifeline-native-policy-value-prepared-index-v1', status: 'PREPARED_NOT_TRAINED',
      identity, manifest_sha256: expectedManifestSha256, test_only: manifest.test_only, domain: manifest.domain,
      source_hashes: manifest.source_hashes, shared_initial_states: manifest.shared_initial_states, split_audit, records: indexRows };
    const indexPath = resolve(runRoot, 'prepared-index.json'), existing = await optional(indexPath);
    const expectedBytes = Buffer.from(JSON.stringify(index) + '\n');
    let indexSha256;
    if (existing) { check(existing.equals(expectedBytes), 'Existing prepared index differs'); indexSha256 = sha(existing); }
    else indexSha256 = await writeExclusiveAtomic(indexPath, index);
    await saveProgress('PREPARED_NOT_TRAINED');
    return { status: 'PREPARED_NOT_TRAINED', identity, newRecords, completedRecords: cp.completed.length,
      totalRecords: manifest.records.length, indexPath, indexSha256 };
  } finally {
    await new Promise(done => guard.close(done));
  }
}
