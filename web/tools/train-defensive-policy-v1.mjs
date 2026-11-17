// Bounded offline candidate fitting. Output is deliberately not a runtime
// manifest: training, strength testing and product admission stay separate.
import { readFile, mkdir, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { assertCompletedTrainingLabel, DEFENSIVE_TRAINING_CONTRACT } from "../web前端/DefensiveTrainingTeacher.js";
import { atomic, lease, readJson, root, sealed, sha, unseal } from "./neural-posttraining-data-v2.mjs";
import { assertSourceBoundDefensiveSample, engineFromTrainingState, SOURCES } from "./defensive-training-data-v1.mjs";

const check = (condition, message) => { if (!condition) throw new Error(message); };
export async function readDefensiveManifest(directory) {
  const manifestPath = resolve(directory, "manifest.json"), bytes = await readFile(manifestPath), manifest = JSON.parse(bytes);
  check(manifest.schema === "lifeline-defensive-training-dataset-v1"
    && manifest.status === "COMPLETE_DATA_NOT_TRAINED"
    && JSON.stringify(manifest.contract) === JSON.stringify(DEFENSIVE_TRAINING_CONTRACT),
  "New training rejects old shallow/rollout-only datasets; compile defensive depth>=3 labels first");
  const hashFormat = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  check(hashFormat(manifest.identity) && hashFormat(manifest.input_sha256) && manifest.minimumCompletedDepth === 3,
    "Invalid defensive dataset identity or protocol metadata");
  check(manifest.source_hashes && typeof manifest.source_hashes === "object" && !Array.isArray(manifest.source_hashes)
    && Object.keys(manifest.source_hashes).length === SOURCES.length
    && SOURCES.every(path => Object.hasOwn(manifest.source_hashes, path) && hashFormat(manifest.source_hashes[path])),
  "Invalid defensive dataset source list or hashes");
  for (const path of SOURCES)
    check(sha(await readFile(resolve(root, path))) === manifest.source_hashes[path], `Defensive dataset source drift: ${path}`);
  check(Array.isArray(manifest.samples), "Invalid defensive dataset samples");
  const seen = new Set();
  for (const record of manifest.samples) {
    check(record && typeof record.id === "string" && /^[-a-zA-Z0-9_]{1,100}$/.test(record.id)
      && record.path === `samples/${record.id}.json` && hashFormat(record.sha256), "Invalid defensive sample record");
    const path = resolve(directory, record.path);
    check(path.startsWith(`${resolve(directory)}/`) || path.startsWith(`${resolve(directory)}\\`), "Dataset path escapes run root");
    check(!seen.has(record.id), "Duplicate defensive sample ID"); seen.add(record.id);
  }
  return { manifest, manifestHash: sha(bytes) };
}
export async function readDefensiveSample(directory, manifest, record) {
  const raw = await readFile(resolve(directory, record.path));
  check(sha(raw) === record.sha256, "Defensive sample hash mismatch");
  const value = unseal(JSON.parse(raw));
  check(value.identity === manifest.identity && value.id === record.id && value.split === record.split
    && ["train", "validation"].includes(value.split), "Defensive sample identity/split mismatch");
  check(value.label.moves.every(move => Array.isArray(move.features) && move.features.length === 17
    && move.features.every(Number.isFinite) && move.features[16] === Number(move.point === null)), "Incomplete defensive action features");
  return value;
}
export function checkDefensiveSplits(samples) {
  const splitHashes = new Map();
  // Identity hashes preserve original evidence bytes. Split isolation instead
  // ignores JSON object-key order; arrays retain their declared order.
  const ordered = value => Array.isArray(value) ? value.map(ordered)
    : value && typeof value === "object"
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])])) : value;
  for (const value of samples) {
    check(value.sourceState && typeof value.sourceState === "object" && !Array.isArray(value.sourceState),
      "Missing full state in defensive dataset");
    const position = sha(JSON.stringify(ordered(value.sourceState)));
    check(!splitHashes.has(position) || splitHashes.get(position) === value.split,
      "The same full position cannot enter both train and validation");
    splitHashes.set(position, value.split);
  }
  check(samples.some(row => row.split === "train") && samples.some(row => row.split === "validation"), "Whole-position train/validation splits are required");
}
export async function loadDefensiveDataset(directory, verification = {}) {
  const dataset = await readDefensiveManifest(directory), samples = [];
  for (const record of dataset.manifest.samples) {
    const value = await readDefensiveSample(directory, dataset.manifest, record);
    assertSourceBoundDefensiveSample(value, verification);
    samples.push(value);
  }
  checkDefensiveSplits(samples);
  return { ...dataset, samples };
}
export function encodeDefensiveNeuralSample(sample, options, encodePosition) {
  const engine = engineFromTrainingState(sample.sourceState);
  const encoded = encodePosition(engine, sample.label.moves, options), n = engine.validPositions.length;
  const target = Array(n + 1).fill(0);
  for (const move of sample.label.moves) {
    const i = move.point === null ? n : engine._keyToIdx.get(move.point.join(','));
    check(Number.isFinite(move.target) && move.target >= 0, "Invalid teacher policy target");
    target[i] = move.target;
  }
  check(Math.abs(target.reduce((a, b) => a + b, 0) - 1) < 1e-5, "Malformed teacher policy");
  return { id: sample.id, split: sample.split, sourceStateHash: sample.sourceStateHash, ...encoded, target };
}
function probabilities(moves, weights) {
  const scores = moves.map(move => move.features.reduce((sum, x, i) => sum + x * weights[i], 0));
  const max = Math.max(...scores), values = scores.map(score => Math.exp(score - max)), total = values.reduce((a, b) => a + b, 0);
  return values.map(value => value / total);
}
function loss(samples, weights) {
  return samples.reduce((sum, row) => {
    const probs = probabilities(row.label.moves, weights);
    return sum - row.label.moves.reduce((value, move, i) => value + move.target * Math.log(Math.max(1e-30, probs[i])), 0);
  }, 0) / samples.length;
}
export async function defensiveTrainMain(args) {
  const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
  check(option("--data-root", null), "Use --data-root complete-defensive-dataset-directory");
  const dataRoot = resolve(option("--data-root")), runRoot = resolve(option("--run-root", "local_artifacts/defensive-training-v1/model"));
  const architecture = option("--architecture", "linear17");
  check(["linear17", "relation-policy-g11-v1"].includes(architecture), "Unknown defensive architecture");
  const totalUpdates = Number(option("--updates", "100")), learningRate = Number(option("--learning-rate", architecture === "linear17" ? "0.03" : "0.001"));
  const maxUnits = Number(option("--max-new-units", "1")), maxSeconds = Number(option("--max-seconds", "30"));
  check(Number.isInteger(totalUpdates) && totalUpdates >= 1 && totalUpdates <= (architecture === "linear17" ? 1000 : 10000000)
    && Number.isInteger(maxUnits) && maxUnits >= 0 && Number.isFinite(maxSeconds) && maxSeconds > 0
    && Number.isFinite(learningRate) && learningRate > 0 && learningRate <= 1, "Invalid bounded fitting configuration");
  const verification = { maxVerificationNodes: Number(option("--max-verification-nodes-per-label", "100000")),
    verificationTimeMs: Number(option("--verification-time-ms-per-label", "10000")) };
  if (architecture === "relation-policy-g11-v1") {
    const dataset = await readDefensiveManifest(dataRoot);
    const testOnly = args.includes("--test-only-small-board");
    const allowedRoots = [resolve(root, "working/tmp"), resolve(root, "working/local_artifacts")];
    check(allowedRoots.some(p => runRoot.startsWith(`${p}\\`) || runRoot.startsWith(`${p}/`)),
      "Neural run root must be inside working/tmp or working/local_artifacts");
    const { encodeDefensiveNeuralPosition } = await import("./defensive-neural-encoder-v1.mjs");
    const encodeSample = (sample, options) => encodeDefensiveNeuralSample(sample, options, encodeDefensiveNeuralPosition);
    const { prepareNeuralDataset } = await import("./defensive-neural-prepare-v1.mjs");
    const paths = [...new Set([...SOURCES, "web/tools/train-defensive-policy-v1.mjs", "web/tools/defensive-neural-encoder-v1.mjs", "web/tools/defensive-neural-prepare-v1.mjs",
      "web/tools/train_defensive_neural_v1.py", "web/tools/defensive-neural-inference-v1.mjs"])];
    const sources = Object.fromEntries(await Promise.all(paths.map(async p => [p, sha(await readFile(resolve(root, p)))])));
    check(SOURCES.every(path => sources[path] === dataset.manifest.source_hashes[path]), "Defensive dataset source drift during preparation");
    const batchSize = Number(option("--batch-size", "16")), seed = Number(option("--seed", "1"));
    check(Number.isInteger(batchSize) && batchSize >= 1 && batchSize <= 256
      && Number.isSafeInteger(seed) && seed >= 0 && seed <= 2147483647, "Invalid neural batch or seed");
    const device = option("--device", "cuda");
    check(["cpu", "cuda"].includes(device), "Device must be cpu or cuda");
    const testKillStep = option("--test-kill-parent-after-step", null);
    const testGuardianJob = option("--test-guardian-job-name", null);
    check(testKillStep === null || (testOnly && Number.isInteger(Number(testKillStep)) && Number(testKillStep) > 0
      && Number(testKillStep) < totalUpdates && /^Local\\LIFELINE-J-[a-f0-9]{64}$/.test(testGuardianJob ?? "")),
    "Kill injection requires a bounded test fixture and named Windows guardian job");
    const config = { architecture, dataset: dataset.manifestHash, sources, totalUpdates, learningRate, batchSize, seed, testOnly, device, verification };
    const progressIdentity = sha(JSON.stringify({ schema: "lifeline-neural-preparation-and-fit-v1", config }));
    const deadline = Date.now() + maxSeconds * 1000;
    await mkdir(runRoot, { recursive: true });
    const actualRun = (await realpath(runRoot)).toLowerCase();
    const physicalRoots = await Promise.all(allowedRoots.map(async p => (await realpath(p)).toLowerCase()));
    check(physicalRoots.some(p => actualRun.startsWith(`${p}\\`) || actualRun.startsWith(`${p}/`)),
      "Neural run root resolves outside local artifact directories");
    const guard = await lease(actualRun);
    try {
      const checkInputs = async (samples = dataset.manifest.samples) => {
        for (const [path, hash] of Object.entries(sources))
          check(sha(await readFile(resolve(root, path))) === hash, `Neural training source drift: ${path}`);
        check(sha(await readFile(resolve(dataRoot, "manifest.json"))) === dataset.manifestHash, "Defensive training dataset drift");
        for (const sample of samples)
          check(sha(await readFile(resolve(dataRoot, sample.path))) === sample.sha256, `Defensive sample drift: ${sample.id}`);
      };
      const priorReceipt = await readJson(resolve(runRoot, "fit-receipt.json"), true);
      if (priorReceipt) {
        const prior = unseal(priorReceipt);
        check(prior.candidate_sha256 === sha(await readFile(resolve(runRoot, "candidate.json")))
          && prior.dataset_manifest_sha256 === dataset.manifestHash, "Fit receipt or candidate corruption");
      }
      const prepared = await prepareNeuralDataset({ directory: dataRoot, runRoot, dataset, identity: progressIdentity,
        totalUpdates, verification, maxUnits, deadline, resume: args.includes("--resume"), testOnly,
        faultAfterUnit: args.includes("--fault-prepare-after-unit"), faultIfVerifyId: option("--fault-if-verify-id", null),
        readSample: readDefensiveSample, checkSplits: checkDefensiveSplits, verifySample: assertSourceBoundDefensiveSample,
        encodeSample, checkInputs });
      await checkInputs();
      if (prepared.status === "FAULT_AFTER_UNIT") return 79;
      if (prepared.status !== "PREPARED") return 75;
      const payload = { config, samples: prepared.rows, progressIdentity, preparedUnits: dataset.manifest.samples.length,
        maxUnits: Math.max(0, maxUnits - prepared.newUnits), maxSeconds: Math.max(0, (deadline - Date.now()) / 1000),
        testKillStep: testKillStep === null ? null : Number(testKillStep), testGuardianJob,
        resume: args.includes("--resume") };
      const child = spawn(option("--python", "python"), [resolve(root, "web/tools/train_defensive_neural_v1.py"), runRoot],
        { cwd: root, windowsHide: true, stdio: ["pipe", "inherit", "inherit"] });
      const result = new Promise((done, fail) => { child.once("error", fail); child.once("close", (code, signal) => done({ code, signal })); });
      child.stdin.on("error", error => { if (error.code !== "EPIPE") console.error(error); });
      child.stdin.end(JSON.stringify(payload));
      const outcome = await result;
      await checkInputs();
      const rechecked = await prepareNeuralDataset({ directory: dataRoot, runRoot, dataset, identity: progressIdentity,
        totalUpdates, verification, maxUnits: 0, deadline: Date.now(), resume: true, testOnly,
        readSample: readDefensiveSample, checkSplits: checkDefensiveSplits, verifySample: assertSourceBoundDefensiveSample,
        encodeSample, checkInputs, validationOnly: true });
      check(rechecked.status === "PREPARED" && sha(JSON.stringify(rechecked.rows)) === sha(JSON.stringify(prepared.rows)),
        "Neural prepared evidence changed during fitting");
      if (outcome.code === 0) {
        const candidatePath = resolve(runRoot, "candidate.json");
        if (testOnly && args.includes("--fault-corrupt-candidate-seal")) {
          const corrupted = JSON.parse(await readFile(candidatePath));
          corrupted.body.weights['point2.bias'][0] += 1;
          await atomic(candidatePath, corrupted);
        }
        const bytes = await readFile(candidatePath);
        // Python owns this seal's canonical JSON format, including its float
        // formatting. Verify exactly the bytes Node will bind in its receipt.
        const verifier = spawn(option("--python", "python"), [resolve(root, "web/tools/train_defensive_neural_v1.py"), "--verify-candidate"],
          { cwd: root, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
        let stdout = "", stderr = "";
        verifier.stdout.on("data", chunk => { stdout += chunk; if (stdout.length > 4096) verifier.kill(); });
        verifier.stderr.on("data", chunk => { stderr += chunk; if (stderr.length > 4096) verifier.kill(); });
        const verified = new Promise((done, fail) => { verifier.once("error", fail); verifier.once("close", code => done(code)); });
        verifier.stdin.on("error", error => { if (error.code !== "EPIPE") console.error(error); });
        verifier.stdin.end(bytes);
        check(await verified === 0, `Neural candidate seal validation failed: ${stderr.slice(0, 1000)}`);
        const candidateVerification = JSON.parse(stdout);
        check(candidateVerification.sha256 === sha(bytes) && sha(await readFile(candidatePath)) === sha(bytes),
          "Neural candidate changed during seal verification");
        await checkInputs();
        const finalPrepared = await prepareNeuralDataset({ directory: dataRoot, runRoot, dataset, identity: progressIdentity,
          totalUpdates, verification, maxUnits: 0, deadline: Date.now(), resume: true, testOnly,
          readSample: readDefensiveSample, checkSplits: checkDefensiveSplits, verifySample: assertSourceBoundDefensiveSample,
          encodeSample, checkInputs, validationOnly: true });
        check(finalPrepared.status === "PREPARED" && sha(JSON.stringify(finalPrepared.rows)) === sha(JSON.stringify(prepared.rows)),
          "Neural prepared evidence changed during candidate verification");
        const candidate = JSON.parse(bytes).body;
        const progress = await readJson(resolve(runRoot, "progress.json"));
        check(candidate?.schema === "lifeline-defensive-relation-policy-v1" && candidate.identity === candidateVerification.identity
          && candidate.identity === progress.training_identity
          && progress.identity === progressIdentity && progress.status === "COMPLETE" && Object.entries(config).every(([key, value]) => key === "sources"
            ? Object.entries(value).every(([path, hash]) => candidate.config.sources?.[path] === hash)
              && Object.keys(candidate.config.sources).length === Object.keys(value).length
            : key === "verification" ? Object.entries(value).every(([k, v]) => candidate.config.verification?.[k] === v)
              : candidate.config?.[key] === value),
        "Neural candidate/progress binding mismatch");
        const preparationBytes = await readFile(resolve(runRoot, "prepare-checkpoint.json"));
        const preparation = unseal(JSON.parse(preparationBytes));
        const receipt = { schema: "lifeline-defensive-neural-qualified-fit-receipt-v1", identity: candidate.identity,
          progress_identity: progressIdentity, preparation_checkpoint_sha256: sha(preparationBytes),
          prepared_units: preparation.completed,
          candidate_sha256: sha(bytes), dataset_manifest_sha256: dataset.manifestHash,
          sample_sha256: Object.fromEntries(dataset.manifest.samples.map(s => [s.id, s.sha256])),
          source_hashes: sources, verification_limits: verification,
          status: "QUALIFIED_POLICY_FIT_NOT_STRENGTH_VERIFIED" };
        const receiptPath = resolve(runRoot, "fit-receipt.json"), old = await readJson(receiptPath, true);
        if (old) check(JSON.stringify(unseal(old)) === JSON.stringify(receipt), "Fit receipt drift or corruption");
        else await atomic(receiptPath, sealed(receipt));
      }
      return outcome.code ?? 78;
    } finally { await new Promise(done => guard.close(done)); }
  }
  const dataset = await loadDefensiveDataset(dataRoot, verification);
  const sourcePaths = ["web/tools/train-defensive-policy-v1.mjs", "web/web前端/DefensiveTrainingTeacher.js"];
  const sources = Object.fromEntries(await Promise.all(sourcePaths.map(async path => [path, sha(await readFile(resolve(root, path)))])));
  const identity = sha(JSON.stringify({ sources, dataset: dataset.manifestHash, totalUpdates, learningRate }));
  const training = dataset.samples.filter(row => row.split === "train"), validation = dataset.samples.filter(row => row.split === "validation");
  await mkdir(runRoot, { recursive: true });
  const guard = await lease(runRoot);
  try {
    const old = await readJson(resolve(runRoot, "checkpoint.json"), true);
    const cp = old ? unseal(old) : { identity, step: 0, weights: Array(17).fill(0), units: 0 };
    check(cp.identity === identity && cp.step === cp.units && cp.step <= totalUpdates
      && cp.weights.length === 17 && cp.weights.every(Number.isFinite), "Defensive training checkpoint identity or state corruption");
    const save = async status => {
      await atomic(resolve(runRoot, "checkpoint.json"), sealed(cp));
      await atomic(resolve(runRoot, "progress.json"), { identity, status, progress_units: cp.step,
        completed_updates: cp.step, total_updates: totalUpdates });
    };
    const started = Date.now(); let units = 0;
    while (cp.step < totalUpdates) {
      for (const [file, status] of [["STOP", "STOPPED"], ["PAUSE", "PAUSED"]]) {
        try { await readFile(resolve(runRoot, file)); await save(status); return 75; }
        catch (error) { if (error.code !== "ENOENT") throw error; }
      }
      if (units >= maxUnits || Date.now() - started >= maxSeconds * 1000) { await save("YIELDED"); return 75; }
      const gradient = Array(17).fill(0);
      for (const sample of training) {
        assertCompletedTrainingLabel(sample.label); // No bypass through a legacy loader.
        const probs = probabilities(sample.label.moves, cp.weights);
        sample.label.moves.forEach((move, action) => move.features.forEach((feature, i) => {
          gradient[i] += (probs[action] - move.target) * feature / training.length;
        }));
      }
      cp.weights = cp.weights.map((weight, i) => weight - learningRate * gradient[i]);
      check(cp.weights.every(Number.isFinite), "Nonfinite defensive candidate weights");
      cp.step++; cp.units++; units++; await save("RUNNING");
      if (args.includes("--fault-after-checkpoint")) return 79;
    }
    for (const [path, hash] of Object.entries(sources))
      check(sha(await readFile(resolve(root, path))) === hash, "Defensive training source drift");
    check(sha(await readFile(resolve(dataRoot, "manifest.json"))) === dataset.manifestHash, "Defensive training dataset drift");
    await atomic(resolve(runRoot, "candidate.json"), sealed({ schema: "lifeline-defensive-linear17-candidate-v1",
      identity, weights: cp.weights, passFeature: 16, training: { dataset: dataset.manifestHash, updates: cp.step,
        minimumCompletedDepth: 3, contract: DEFENSIVE_TRAINING_CONTRACT },
      trainingLoss: loss(training, cp.weights), validationLoss: loss(validation, cp.weights),
      status: "TRAINED_NOT_STRENGTH_VERIFIED", strength_verified: false, runtime_admitted: false }));
    await save("COMPLETE"); return 0;
  } finally { await new Promise(done => guard.close(done)); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = await defensiveTrainMain(process.argv.slice(2)); }
  catch (error) { console.error(error.stack); process.exitCode = error.code === "EADDRINUSE" ? 76 : 78; }
}
