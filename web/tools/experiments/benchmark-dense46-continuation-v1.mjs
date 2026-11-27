// Timing is permitted only for the exact previously trace-verified case/mode.
// Each named invocation is bounded and persists completed paired observations.
import assert from "node:assert/strict";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { sha, readManifest, hashes, manifestURL, persistentValue, workStats, setupCase, boundedRun } from "./verify-dense46-continuation-v1.mjs";

if (isMainThread) {
  const [caseId, mode, correctnessFile, output] = process.argv.slice(2);
  assert.ok(caseId && ["hard", "anytime"].includes(mode) && correctnessFile && output,
    "Usage: node benchmark-dense46-continuation-v1.mjs <p3|p4|p5|p6> <hard|anytime> <correctness.json> <new-output.json>");
  const manifest = readManifest(), sourceHashes = hashes(manifest), proofBytes = readFileSync(correctnessFile);
  assert.deepEqual(sourceHashes, manifest.sourceHashes);
  const proof = JSON.parse(proofBytes);
  assert.equal(proof.status, "PASS_DENSE46_COMPLETE_CONTINUATION_EXACT");
  assert.equal(proof.caseId, caseId); assert.equal(proof.mode, mode);
  assert.equal(proof.manifestSha256, sha(readFileSync(manifestURL)));
  assert.deepEqual(proof.sourceHashes, sourceHashes); assert.deepEqual(proof.endSourceHashes, sourceHashes);
  const expected = proof.progress.find(row => row.type === "complete"); assert.ok(expected?.completedResponses > 0);
  const report = { schema: "lifeline-dense46-continuation-timing-v1", status: "RUNNING", caseId, mode,
    command: [process.execPath, ...process.argv.slice(1)], node: process.version, sourceHashes,
    manifestSha256: sha(readFileSync(manifestURL)), correctnessSha256: sha(proofBytes), settings: manifest.settings,
    scope: "Uninstrumented full getTopMoves including roots, continuation and canonical scoring. Same bounded node work, actual topN5. Three measured alternating pairs after one warm pair.",
    concurrency: "Requires coordinator-confirmed exclusive CPU window; not independently established by this script" };
  await boundedRun({ report, output, workerURL: new URL(import.meta.url), data: { manifest, caseId, mode, expected, job: "timing" },
    stopMs: manifest.settings.timingWorkerStopMs, expectedUnits: 1, successStatus: "PASS_DENSE46_COMPLETE_CONTINUATION_FIXED_WORK_TIMING" });
} else if (workerData?.job === "timing") {
  const { manifest, caseId, mode, expected } = workerData;
  const { engine, medium, before, saveState, originalRuntime, candidateRuntime } = await setupCase(manifest, caseId);
  const [{ MultiplayerRolloutAI: Original }, { MultiplayerRolloutAI: Candidate }] = await Promise.all([
    import("../../web前端/MultiplayerRollout.js"), import("./MultiplayerDense46Rollout.generated.mjs"),
  ]);
  const observations = [];
  for (let repeat = -manifest.settings.timingWarmupPairs; repeat < manifest.settings.timingMeasuredPairs; repeat++) {
    const pair = {};
    for (const variant of repeat >= 0 && repeat % 2 ? ["candidate", "original"] : ["original", "candidate"]) {
      const AI = variant === "original" ? Original : Candidate;
      const Fast = variant === "original" ? originalRuntime.FastMultiplayerPolicy : candidateRuntime.FastMultiplayerPolicy;
      const ai = new AI({ basePolicy: medium.policySpec, responsePolicies: [medium.policySpec], fallbackPolicy: new Fast(medium.policySpec),
        timeMs: Infinity, rolloutPlies: manifest.settings.rolloutPlies, nodeBudget: manifest.settings.nodeBudget,
        publishCompletedComparisons: mode === "anytime", traceComparisons: true });
      const started = performance.now(), moves = ai.getTopMoves(engine, engine.currentPlayer, manifest.settings.topN);
      const elapsedMs = performance.now() - started, work = workStats(ai.lastSearch);
      assert.deepEqual(persistentValue(moves), expected.moves); assert.deepEqual(work, expected.work);
      assert.deepEqual(saveState(engine), before);
      pair[variant] = { variant, elapsedMs, rootPreparationMs: ai.lastSearch.rootPreparationMs, fallbackMs: ai.lastSearch.fallbackMs };
    }
    const row = { type: "pair", repeat, warmup: repeat < 0, samples: [pair.original, pair.candidate], exactOutputAndWork: true };
    parentPort.postMessage(row); if (repeat >= 0) observations.push(...row.samples);
  }
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const summarize = variant => {
    const rows = observations.filter(row => row.variant === variant);
    return { totalDecisionMedianMs: median(rows.map(row => row.elapsedMs)),
      rootPreparationMedianMs: median(rows.map(row => row.rootPreparationMs)),
      continuationAndScoringMedianMs: median(rows.map(row => row.elapsedMs - row.rootPreparationMs)),
      maxMs: Math.max(...rows.map(row => row.elapsedMs)) };
  };
  const original = summarize("original"), candidate = summarize("candidate");
  parentPort.postMessage({ type: "complete", caseId, mode, original, candidate,
    totalSpeedup: original.totalDecisionMedianMs / candidate.totalDecisionMedianMs,
    exactOutputAndWork: true, completedResponsesPerDecision: expected.completedResponses,
    work: expected.work, limits: ["Fixed work, not a wall-clock-budget strength comparison", "No cold Worker, browser or universal one-second claim"] });
}
