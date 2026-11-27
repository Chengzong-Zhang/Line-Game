// Selection only: reads audited train inputs, never labels or other splits.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha, seal } from './multiplayer-data-lib.mjs';
import { qualificationDataContract, selectQualificationSamples } from './multiplayer-teacher-qualification-lib.mjs';
const config = {
  dataRoot: 'local_artifacts/multiplayer-20261023/late-data-v1',
  canonicalPath: 'docs/verification/multiplayer-20261022/late-data-v1-canonical.json',
  exclusionsPath: 'docs/verification/multiplayer-20261022/teacher-cost-exclusions-v1.json',
  expected: {
    manifestSha256: '408301889d59183c8ffcf2e74aa74e82f16e64dda5ba3d2da777836a751c2298',
    datasetIdentity: '6c095740ba5918a4148e0641d7a440bdf8e715ac4c5b7a6fc60be98c79eee9d5',
    canonicalSha256: 'a69ebab08bc55f1556087f4f8c7bc495f18989312fd6c29112aebf93c48a81e4',
    canonicalVerifierSha256: '4924a53da913f4ce0bd2af2a0768394c3b6bc4420bae9c3d98ab391426dfc120',
  },
};
const contract = await qualificationDataContract(config), selected = selectQualificationSamples(contract);
const sourceHashes = Object.fromEntries(await Promise.all([fileURLToPath(import.meta.url),
  fileURLToPath(new URL('./multiplayer-teacher-qualification-lib.mjs', import.meta.url))]
  .map(async path => [resolve(path), sha(await readFile(path))])));
const body = { schema: 'lifeline-teacher-trial-and-qualification-selection-v1', status: 'FROZEN_SELECTION_NO_LABELS_OR_CONTINUATIONS_RUN',
  createdEpochMs: Date.now(), ...config, ...selected, sourceHashes, inputFiles: contract.files,
  selectionRule: 'Train only, ply>=96; remove cost sample IDs and conservative observation hashes. Per player count, round-robin replicas ascending, earliest available ply first, until four trial states. The first two distinct trajectories are qualification states. Never replace based on labels or outcomes.',
  trialUniqueTrajectories: new Set(selected.trial.map(row => row.trajectoryId)).size,
  qualificationUniqueTrajectories: new Set(selected.qualification.map(row => row.trajectoryId)).size,
  qualificationUnits: 48, firstChoices: ['teacher', 'medium', 'gnn'], opponentResponses: ['medium', 'simple'],
  boundary: 'Sixteen trial samples are not sixteen independent trajectories. Teacher horizons, trial budgets and real qualification execution remain unconfigured and unlaunched.' };
const output = resolve(process.argv[2] ?? 'docs/verification/multiplayer-20261022/teacher-qualification-selection-v1.json');
await writeFile(output, JSON.stringify(seal(body), null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: body.status, trial: selected.trial.map(row => row.sampleId),
  qualification: selected.qualification.map(row => row.sampleId), trialUniqueTrajectories: body.trialUniqueTrajectories,
  qualificationUniqueTrajectories: body.qualificationUniqueTrajectories }));
