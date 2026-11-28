// Preserve failed latency evidence as well as passing receipts. This verifier
// keeps the original 112-request gate and adds a separate fresh-Worker 24 gate.
import { readFile, writeFile } from "node:fs/promises";
import { resolve, relative, sep } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Provide a raw browser receipt and a new compact output path.");
const bytes = await readFile(input), raw = JSON.parse(bytes), sha = value => createHash("sha256").update(value).digest("hex");
const violations = [], verify = (ok, detail) => { if (!ok) violations.push(detail); };
const cold = raw.coldWorkers === true, tiers = cold ? ["hard", "ultimate"] : ["easy", "medium", "hard", "ultimate"];
const expectedCases = new Map();
for (const players of [3,4,5,6]) {
  for (const size of cold ? [15] : [5,9,15]) expectedCases.set(`initial-${players}-${size}`, { players, size, turn: 0 });
  for (const turn of cold ? [128] : [32,96,128]) expectedCases.set(`complex-${players}-${turn}`, { players, size: 15, turn });
  // skipTurn increments positionRevision and consecutiveSkips, not turnCount.
  expectedCases.set(`terminal-threat-${players}-15`, { players, size: 15, turn: 128 });
}
const expectedRequests = expectedCases.size * tiers.length;
verify(raw.schema === "lifeline-multiplayer-browser-v1", "Unexpected raw schema");
verify(raw.status === "PASS", `Harness status ${raw.status}`);
verify(Array.isArray(raw.errors) && raw.errors.length === 0, `Harness errors: ${JSON.stringify(raw.errors)}`);
verify(JSON.stringify(raw.tiers) === JSON.stringify(tiers), "Wrong tier order or tier set");
verify(cold || raw.coldWorkers === false || raw.coldWorkers === undefined, "Invalid coldWorkers flag");
const rows = Array.isArray(raw.rows) ? raw.rows : [];
verify(rows.length === expectedRequests, `Expected ${expectedRequests} requests; found ${rows.length}`);
const requiredSources = ["GameEngine.js", "AIEngine.js", "AIStateProtocol.js", "AIWorker.js", "MultiplayerRuntime.js", "MultiplayerModel.js",
  "MultiplayerSearch.js", "MultiplayerRollout.js", "ThreePlayerRuntime.js", "ThreePlayerModels.js", "ThreePlayerSearchOptions.js", "ThreePlayerSearchAI.js",
  "ThreePlayerAI.js", "HexPlayerAI.js", "ResearchAI.js", "assets/research-ai/three-player-policy-v1.json",
  "assets/research-ai/three-player-search-v4-round12.json", "assets/research-ai/hex-player-policy-v1.json", "tests/multiplayer-browser.mjs",
  "assets/research-ai/multiplayer-v1/manifest.json", "assets/research-ai/multiplayer-v1/multiplayer-ultimate-v1.f32"];
const sourceHashes = raw.sourceHashes ?? {}, sourceChecks = [];
verify(JSON.stringify(Object.keys(sourceHashes).sort()) === JSON.stringify([...requiredSources].sort()), "Source/weight coverage differs from required 21 files");
const frontend = resolve("web/web前端");
for (const [name, expected] of Object.entries(sourceHashes)) {
  const path = resolve(frontend, name), inside = relative(frontend, path);
  if (inside === ".." || inside.startsWith(".." + sep)) { verify(false, `Escaped source path: ${name}`); continue; }
  let actual = null;
  try { actual = sha(await readFile(path)); } catch (error) { verify(false, `Cannot read source: ${name}: ${error.code}`); }
  const matched = actual === expected;
  verify(matched, `Current source drift: ${name}`);
  sourceChecks.push({ name, expected, actual, matched });
}
const rowKeys = new Set();
for (const row of rows) {
  const id = `${row.case}/${row.tier}`, expected = expectedCases.get(row.case);
  verify(!rowKeys.has(id), `Duplicate request: ${id}`); rowKeys.add(id);
  verify(Boolean(expected) && tiers.includes(row.tier), `Unexpected request: ${id}`);
  if (expected) {
    verify(row.playerCount === expected.players && row.gridSize === expected.size && row.turn === expected.turn, `Wrong state metadata: ${id}`);
  }
  verify(row.modelId === `multiplayer-${row.tier}-v1`, `Wrong model identity: ${id}`);
  verify(Number.isFinite(row.elapsedMs) && row.elapsedMs >= 0, `Invalid elapsed time: ${id}`);
  verify(Number.isFinite(row.readyElapsedMs) && row.readyElapsedMs >= 0 && row.readyElapsedMs <= row.elapsedMs,
    `Missing or invalid Worker READY time: ${id}`);
  verify(row.move === null || Array.isArray(row.move) && row.move.length === 2 && row.move.every(Number.isInteger), `Invalid move encoding: ${id}`);
  for (const phase of row.stats?.completedPhases ?? []) verify(phase.roots === row.stats.legalRoots && phase.roots > 0
    && Number.isInteger(phase.responsePolicies) && phase.responsePolicies > 0, `Incomplete root sweep published: ${id}`);
  if (["hard", "ultimate"].includes(row.tier)) {
    const stats = row.stats ?? {}, anytime = row.tier === "ultimate";
    verify(stats.publicationMode === (anytime ? "completed-comparisons" : "complete-phase"), `Wrong publication mode: ${id}`);
    verify(Number.isInteger(stats.completedRootComparisons) && stats.completedRootComparisons >= 0
      && (anytime || stats.completedRootComparisons === 0), `Invalid completed comparison count: ${id}`);
    verify(Number.isInteger(stats.acceptedPartialImprovements) && stats.acceptedPartialImprovements >= 0
      && stats.acceptedPartialImprovements <= stats.completedRootComparisons, `Invalid accepted comparison count: ${id}`);
    verify(["fallback", anytime ? "completed-comparison" : "complete-phase"].includes(stats.decisionSource)
      && typeof stats.usedFallback === "boolean" && (stats.decisionSource === "fallback") === stats.usedFallback,
      `Inconsistent decision/fallback source: ${id}`);
    verify(["fallback-only", anytime ? "complete-response-prefix" : "complete-root-phase"].includes(stats.selectedEvaluation),
      `Invalid selected evaluation kind: ${id}`);
    verify(Array.isArray(stats.anytimePhases) && (anytime || stats.anytimePhases.length === 0), `Invalid anytime phases: ${id}`);
    for (const phase of stats.anytimePhases ?? []) {
      verify(phase.roots === stats.legalRoots && phase.roots > 0 && Number.isInteger(phase.evaluatedRoots)
        && phase.evaluatedRoots >= 0 && phase.evaluatedRoots <= phase.roots && typeof phase.completed === "boolean"
        && (!phase.completed || phase.evaluatedRoots === phase.roots)
        && Number.isInteger(phase.responsePolicies) && phase.responsePolicies > 0
        && Number.isInteger(phase.rolloutPlies) && phase.rolloutPlies >= 0 && phase.rolloutPlies <= 48,
        `Invalid partial/complete root coverage: ${id}`);
      if (phase.evaluatedRoots > 0) {
        verify(Number.isFinite(phase.entryIncumbentScore) && Number.isFinite(phase.selectedScore)
          && phase.selectedScore >= phase.entryIncumbentScore && phase.selectedScore <= 1
          && phase.entryIncumbentScore >= 0, `Invalid common-objective scores: ${id}`);
        if (JSON.stringify(phase.selectedPoint) !== JSON.stringify(phase.entryIncumbentPoint))
          verify(phase.selectedScore - phase.entryIncumbentScore >= .02, `Published candidate below fixed-entry threshold: ${id}`);
      } else verify(phase.entryIncumbentScore === null && phase.selectedScore === null, `Unfinished entry published a score: ${id}`);
    }
    if (stats.decisionSource === "completed-comparison") verify(stats.completedRootComparisons > 0, `Unscored comparison selected: ${id}`);
    if (stats.partialPhasePublished) verify(anytime && stats.anytimePhases?.at(-1)?.completed === false
      && stats.anytimePhases?.at(-1)?.acceptedImprovements > 0, `Unproved partial-phase improvement: ${id}`);
    if (anytime) {
      const point = stats.gnnFallbackPoint;
      verify(point === null || Array.isArray(point) && point.length === 2 && point.every(Number.isInteger), `Invalid GNN fallback point: ${id}`);
      verify(stats.fallbackKind === (point === null ? "no-legal-placement-pass" : "gnn-placement-argmax"), `Wrong GNN fallback kind: ${id}`);
      if (stats.usedFallback) verify(JSON.stringify(row.move) === JSON.stringify(point), `GNN fallback action mismatch: ${id}`);
      verify(stats.fallbackMs === 0, `Unexpected secondary fallback policy execution: ${id}`);
    } else verify(stats.fallbackKind === "base-policy", `Wrong Hard fallback kind: ${id}`);
  }
}
for (const name of expectedCases.keys()) for (const tier of tiers) verify(rowKeys.has(`${name}/${tier}`), `Missing request: ${name}/${tier}`);
const elapsed = rows.filter(row => Number.isFinite(row.elapsedMs)).map(row => row.elapsedMs);
const underOneSecond = rows.length === expectedRequests && elapsed.length === expectedRequests && elapsed.every(ms => ms < 1000);
verify(underOneSecond, "One-second latency gate failed or request coverage incomplete");
verify(raw.underOneSecond === underOneSecond, "Raw underOneSecond disagrees with measured rows/coverage");
verify(Number.isFinite(raw.maximumMs) && Math.abs(raw.maximumMs - Math.max(0, ...elapsed)) < 1e-6, "Raw maximumMs differs from rows");
const timing = values => {
  const sorted = values.filter(Number.isFinite).sort((a,b) => a-b), q = p => sorted[Math.floor((sorted.length - 1) * p)] ?? null;
  return { observations: sorted.length, minMs: sorted[0] ?? null, p50Ms: q(.5), p95Ms: q(.95), maxMs: sorted.at(-1) ?? null };
};
const medium = new Map(rows.filter(row => row.tier === "medium").map(row => [row.case, row]));
const completed = row => (row.stats?.completedPhases ?? []).some(phase => phase.roots === row.stats.legalRoots && phase.roots > 0 && phase.responsePolicies > 0);
const countBy = (selected, field) => selected.reduce((counts,row) => {
  const label = row.stats?.[field] ?? "not-reported"; counts[label] = (counts[label] ?? 0) + 1; return counts;
}, {});
const hasGnnFallback = row => row.tier === "ultimate" && row.stats && Object.hasOwn(row.stats,"gnnFallbackPoint");
const summary = selected => ({ requests: selected.length, ...timing(selected.map(row => row.elapsedMs)),
  readiness: { observed: selected.filter(row => Number.isFinite(row.readyElapsedMs)).length,
    readyElapsed: timing(selected.map(row => row.readyElapsedMs)),
    afterReady: timing(selected.filter(row => Number.isFinite(row.readyElapsedMs)).map(row => row.elapsedMs - row.readyElapsedMs)) },
  completedAnyFullRootPhase: selected.filter(completed).length,
  completeRootPhaseRate: selected.length ? selected.filter(completed).length / selected.length : null,
  completedPhaseCount: selected.reduce((n,row) => n + (row.stats?.completedPhases?.length ?? 0), 0),
  noCompletedRootPhase: selected.filter(row => !completed(row)).length,
  publicationModes: countBy(selected, "publicationMode"), fallbackKinds: countBy(selected, "fallbackKind"),
  decisionSources: countBy(selected, "decisionSource"), selectedEvaluations: countBy(selected, "selectedEvaluation"),
  completedComparisonRequests: selected.filter(row => row.stats?.completedRootComparisons > 0).length,
  completedRootComparisons: selected.reduce((n,row) => n + (row.stats?.completedRootComparisons ?? 0), 0),
  acceptedRootImprovements: selected.reduce((n,row) => n + (row.stats?.acceptedPartialImprovements ?? 0), 0),
  partialImprovementPublications: selected.filter(row => row.stats?.partialPhasePublished === true).length,
  gnnFallbackOnlyRequests: selected.filter(row => hasGnnFallback(row) && row.stats.selectedEvaluation === "fallback-only").length,
  comparisonWithGnnFallback: { compared: selected.filter(hasGnnFallback).length,
    retained: selected.filter(row => hasGnnFallback(row) && JSON.stringify(row.move) === JSON.stringify(row.stats.gnnFallbackPoint)).length,
    changed: selected.filter(row => hasGnnFallback(row) && JSON.stringify(row.move) !== JSON.stringify(row.stats.gnnFallbackPoint)).length },
  usedFallback: selected.filter(row => row.stats?.usedFallback === true).length,
  fallbackBudgetExceeded: selected.filter(row => row.stats?.fallbackBudgetExceeded === true).length,
  reusedLinearRootRanking: selected.filter(row => row.stats?.reusedLinearRootRanking === true).length,
  canonicalScoringInterruptions: selected.filter(row => row.stats?.canonicalScoringInterrupted === true).length,
  terminalScoringInterruptions: selected.filter(row => row.stats?.terminalScoringInterrupted === true).length,
  terminalLeaves: selected.reduce((n,row) => n + (row.stats?.terminalLeaves ?? 0), 0),
  inference: timing(selected.map(row => row.stats?.inferenceMs)), fallback: timing(selected.map(row => row.stats?.fallbackMs)),
  comparisonWithMedium: cold ? null : { compared: selected.filter(row => medium.has(row.case)).length,
    sameAction: selected.filter(row => medium.has(row.case) && JSON.stringify(row.move) === JSON.stringify(medium.get(row.case).move)).length,
    changedAction: selected.filter(row => medium.has(row.case) && JSON.stringify(row.move) !== JSON.stringify(medium.get(row.case).move)).length } });
const result = { status: violations.length ? `FAIL_BROWSER_MULTIPLAYER_${expectedRequests}_REQUESTS` : `PASS_BROWSER_MULTIPLAYER_${expectedRequests}_REQUESTS`,
  timestamp: raw.timestamp, userAgent: raw.userAgent, coldWorkers: cold,
  measurement: cold ? "Fresh module Worker per request; constructor/module startup and model loading included" : "Shared module Worker across requests; some first model loads included",
  expectedCases: [...expectedCases.keys()], expectedRequests, rawReceipt: resolve(input), rawReceiptSha256: sha(bytes),
  sourceHashes, sourceChecks, measured: summary(rows), byDifficulty: Object.fromEntries(tiers.map(tier => [tier, summary(rows.filter(row => row.tier === tier))])),
  byDifficultyAndSize: Object.fromEntries(tiers.map(tier => [tier, Object.fromEntries((cold ? [15] : [5,9,15]).map(size =>
    [size, summary(rows.filter(row => row.tier === tier && row.gridSize === size))]))])),
  underOneSecond, overOneSecond: rows.filter(row => row.elapsedMs >= 1000).map(row => ({ case: row.case, tier: row.tier, elapsedMs: row.elapsedMs })),
  phaseAndFallbackRows: rows.filter(row => ["hard", "ultimate"].includes(row.tier)).map(row => ({ case: row.case, tier: row.tier,
    elapsedMs: row.elapsedMs, readyElapsedMs: row.readyElapsedMs ?? null,
    afterReadyMs: Number.isFinite(row.readyElapsedMs) ? row.elapsedMs - row.readyElapsedMs : null,
    move: row.move, completedPhases: row.stats?.completedPhases ?? [],
    publicationMode: row.stats?.publicationMode ?? null, fallbackKind: row.stats?.fallbackKind ?? null,
    decisionSource: row.stats?.decisionSource ?? null, selectedEvaluation: row.stats?.selectedEvaluation ?? null,
    gnnFallbackPoint: hasGnnFallback(row) ? row.stats.gnnFallbackPoint : null,
    completedRootComparisons: row.stats?.completedRootComparisons ?? null,
    acceptedRootImprovements: row.stats?.acceptedPartialImprovements ?? null,
    partialPhasePublished: row.stats?.partialPhasePublished ?? null, anytimePhases: row.stats?.anytimePhases ?? [],
    legalRoots: row.stats?.legalRoots ?? null, usedFallback: row.stats?.usedFallback ?? null,
    fallbackBudgetExceeded: row.stats?.fallbackBudgetExceeded ?? null, reusedLinearRootRanking: row.stats?.reusedLinearRootRanking ?? null,
    inferenceMs: row.stats?.inferenceMs ?? null, fallbackMs: row.stats?.fallbackMs ?? null,
    terminalLeaves: row.stats?.terminalLeaves ?? null, terminalScoringInterrupted: row.stats?.terminalScoringInterrupted ?? null,
    canonicalScoringInterrupted: row.stats?.canonicalScoringInterrupted ?? null,
    sameActionAsMedium: cold ? null : JSON.stringify(row.move) === JSON.stringify(medium.get(row.case)?.move) })),
  violations, verifierSha256: sha(await readFile(fileURLToPath(import.meta.url))),
  command: [process.execPath, ...process.argv.slice(1)],
  boundaries: ["Fixed desktop browser states; no universal hardware/state bound and no playing-strength claim.",
    "Fresh Worker does not clear browser disk/HTTP/code caches; source hashing fetches assets before measurement.",
    "Cold 24 covers size15 only; three-player v4 at sizes5/7/9 is not a cold case.",
    "Same action as Medium and completed search phases are diagnostic counts, not strength measurements.",
    "decisionSource=fallback means the original fallback action was retained; it may have been scored. Pure GNN fallback requires selectedEvaluation=fallback-only.",
    "A completed comparison shares the fixed phase-entry horizon and response prefix; its improvement is a rollout-objective result, not a real win-rate guarantee.",
    "READY and after-READY times are diagnostics only; the one-second gate always includes total startup, model loading and computation time.",
    "Legality, player/revision identity and unchanged request state were checked by the harness; this summarizer independently verifies coverage, identities, timings and current hashes."] };
await writeFile(output, JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: result.status, requests: rows.length, underOneSecond, maxMs: result.measured.maxMs,
  hard: result.byDifficulty.hard, ultimate: result.byDifficulty.ultimate, violations, output }));
if (violations.length) process.exitCode = 1;
