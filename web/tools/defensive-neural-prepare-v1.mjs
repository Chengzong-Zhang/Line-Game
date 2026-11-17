// Durable qualification cache. A unit is written only after the native
// source-bound teacher replay succeeds; hashes detect accidental corruption,
// not malicious modification of the local run directory.
import { mkdir, readFile, readdir, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { atomic, readJson, sealed, sha, unseal } from './neural-posttraining-data-v2.mjs';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const canonical = value => JSON.stringify(value && !Array.isArray(value) && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
export async function readNeuralProgress(path) {
  const obj = await readJson(path, true);
  if (!obj) return null;
  const { integrity, ...body } = obj;
  check(integrity === sha(canonical(body)), 'Corrupt neural progress');
  return body;
}
export async function writeNeuralProgress(path, body) {
  await atomic(path, { ...body, integrity: sha(canonical(body)) });
}
const exists = async path => { try { await readFile(path); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; } };

export async function prepareNeuralDataset({ directory, runRoot, dataset, identity, totalUpdates,
  verification, maxUnits, deadline, resume, testOnly, faultAfterUnit, faultIfVerifyId,
  readSample, checkSplits, verifySample, encodeSample, checkInputs, validationOnly = false }) {
  const records = dataset.manifest.samples, preparedDir = resolve(runRoot, 'prepared');
  const cpPath = resolve(runRoot, 'prepare-checkpoint.json'), progressPath = resolve(runRoot, 'progress.json');
  await mkdir(preparedDir, { recursive: true });
  for (const name of await readdir(runRoot)) {
    if ((name.startsWith('prepare-checkpoint.json.') || name.startsWith('progress.json.')) && name.endsWith('.tmp'))
      await rename(resolve(runRoot, name), resolve(runRoot, `${name}.orphan-${Date.now()}-${Math.random().toString(16).slice(2)}`));
  }
  // All original bytes are re-hashed even when qualification is already cached.
  const originals = [];
  for (const record of records) originals.push(await readSample(directory, dataset.manifest, record));
  checkSplits(originals);
  const old = await readJson(cpPath, true);
  check(!old || resume, 'Existing neural preparation requires explicit --resume');
  const cp = old ? unseal(old) : { schema: 'lifeline-defensive-neural-preparation-v1', identity, completed: [] };
  check(cp.schema === 'lifeline-defensive-neural-preparation-v1' && cp.identity === identity
    && Array.isArray(cp.completed) && cp.completed.length <= records.length, 'Preparation checkpoint identity or state corruption');
  if (!old) {
    check((await readdir(preparedDir)).length === 0, 'Preparation files exist without checkpoint');
    await atomic(cpPath, sealed(cp));
  }
  // Incomplete temporary writes are retained but isolated from committed units.
  for (const name of await readdir(preparedDir)) if (name.endsWith('.tmp'))
    await rename(resolve(preparedDir, name), resolve(preparedDir, `${name}.orphan-${Date.now()}-${Math.random().toString(16).slice(2)}`));
  const unitName = i => `${String(i).padStart(8, '0')}.json`;
  const getUnit = async (i, expectedHash = null) => {
    const record = records[i], path = resolve(preparedDir, unitName(i));
    const bytes = await readFile(path), digest = sha(bytes);
    check(!expectedHash || digest === expectedHash, 'Prepared unit hash mismatch');
    const unit = unseal(JSON.parse(bytes));
    check(unit.schema === 'lifeline-defensive-neural-prepared-unit-v1' && unit.identity === identity
      && unit.index === i && unit.id === record.id && unit.sample_sha256 === record.sha256
      && unit.sourceStateHash === originals[i].sourceStateHash && unit.split === record.split
      && JSON.stringify(unit.qualification?.search) === JSON.stringify(originals[i].label.search)
      && JSON.stringify(unit.qualification?.contract) === JSON.stringify(dataset.manifest.contract)
      && unit.encoded?.id === record.id && unit.encoded?.sourceStateHash === unit.sourceStateHash
      && unit.encoded?.split === record.split, 'Prepared unit identity or source mismatch');
    return { digest, encoded: unit.encoded };
  };
  const rows = [];
  for (let i = 0; i < cp.completed.length; i++) {
    const item = cp.completed[i];
    check(item?.id === records[i].id && item.path === unitName(i) && /^[a-f0-9]{64}$/.test(item.sha256),
      'Preparation checkpoint prefix corruption');
    rows.push((await getUnit(i, item.sha256)).encoded);
  }
  const names = (await readdir(preparedDir)).filter(name => name.endsWith('.json')).sort();
  check(names.length <= records.length && names.length <= cp.completed.length + 1
    && names.every((name, i) => name === unitName(i)),
    'Unexpected prepared unit or non-prefix cache');
  if (names.length === cp.completed.length + 1) {
    const i = cp.completed.length, unit = await getUnit(i);
    cp.completed.push({ id: records[i].id, path: unitName(i), sha256: unit.digest });
    rows.push(unit.encoded); await atomic(cpPath, sealed(cp));
  }
  let progress = await readNeuralProgress(progressPath);
  const hasTrainingCheckpoint = await exists(resolve(runRoot, 'neural-checkpoint.json'));
  check(progress || (!hasTrainingCheckpoint && !await exists(resolve(runRoot, 'candidate.json'))),
    'Missing progress for existing neural training evidence');
  if (progress) {
    check(progress.identity === identity && Number.isSafeInteger(progress.progress_units)
      && Number.isSafeInteger(progress.completed_updates) && progress.completed_updates >= 0
      && progress.completed_updates <= totalUpdates && progress.total_updates === totalUpdates
      && progress.total_samples === records.length && Number.isSafeInteger(progress.completed_samples)
      && progress.completed_samples >= 0 && progress.completed_samples <= cp.completed.length
      && progress.progress_units === progress.completed_samples + progress.completed_updates
      && (cp.completed.length === records.length || progress.completed_updates === 0)
      && (!hasTrainingCheckpoint || progress.completed_samples === records.length)
      && (hasTrainingCheckpoint || (progress.completed_updates === 0 && !progress.training_identity)),
    'Neural progress identity or sequence corruption');
  }
  if (validationOnly) {
    check(cp.completed.length === records.length && progress?.completed_samples === records.length,
      'Incomplete preparation during post-training validation');
    return { status: 'PREPARED', newUnits: 0, rows, progress };
  }
  const saveProgress = async status => {
    const completedUpdates = progress?.completed_updates ?? 0;
    const next = { identity, status, progress_units: cp.completed.length + completedUpdates,
      completed_samples: cp.completed.length, total_samples: records.length,
      completed_updates: completedUpdates, total_updates: totalUpdates };
    if (progress?.training_identity) next.training_identity = progress.training_identity;
    check(!progress || next.progress_units >= progress.progress_units, 'Neural progress would regress');
    await writeNeuralProgress(progressPath, next); progress = next;
  };
  // Recover a unit committed before its progress update without regressing a
  // later training-phase counter or changing a completed status.
  if (!progress || progress.completed_samples < cp.completed.length) await saveProgress('RUNNING');
  let newUnits = 0;
  while (cp.completed.length < records.length) {
    for (const [flag, status] of [['STOP', 'STOPPED'], ['PAUSE', 'PAUSED']]) {
      if (await exists(resolve(runRoot, flag))) { await saveProgress(status); return { status, newUnits }; }
    }
    if (newUnits >= maxUnits || Date.now() >= deadline) {
      await saveProgress('YIELDED'); return { status: 'YIELDED', newUnits };
    }
    const i = cp.completed.length, sample = originals[i], record = records[i];
    if (testOnly && faultIfVerifyId === record.id) throw new Error(`Injected qualification replay failure: ${record.id}`);
    verifySample(sample, verification);
    await checkInputs([record]);
    const unit = { schema: 'lifeline-defensive-neural-prepared-unit-v1', identity, index: i,
      id: record.id, split: record.split, sample_sha256: record.sha256, sourceStateHash: sample.sourceStateHash,
      qualification: { search: sample.label.search, contract: dataset.manifest.contract },
      encoded: encodeSample(sample, { testOnly }) };
    const path = resolve(preparedDir, unitName(i));
    await atomic(path, sealed(unit));
    if (testOnly && faultAfterUnit) return { status: 'FAULT_AFTER_UNIT', newUnits };
    const committed = await getUnit(i);
    cp.completed.push({ id: record.id, path: unitName(i), sha256: committed.digest });
    rows.push(committed.encoded); newUnits++;
    await atomic(cpPath, sealed(cp)); await saveProgress('RUNNING');
  }
  if (progress?.status !== 'COMPLETE') {
    for (const [flag, status] of [['STOP', 'STOPPED'], ['PAUSE', 'PAUSED']]) {
      if (await exists(resolve(runRoot, flag))) { await saveProgress(status); return { status, newUnits }; }
    }
  }
  if (!hasTrainingCheckpoint && (newUnits >= maxUnits || Date.now() >= deadline)) {
    await saveProgress('YIELDED'); return { status: 'YIELDED', newUnits };
  }
  return { status: 'PREPARED', newUnits, rows, progress };
}
