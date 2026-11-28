import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { json, unseal, sha } from './multiplayer-data-lib.mjs';
export const hashValue = value => sha(JSON.stringify(value));
export const pointKey = point => point === null ? 'PASS' : point.join(',');
export const variants = ['teacher', 'medium', 'gnn'];
export const responses = ['medium', 'simple'];

export async function qualificationDataContract({ dataRoot, canonicalPath, exclusionsPath, expected }) {
  assert(expected?.manifestSha256 && expected?.canonicalSha256 && expected?.datasetIdentity && expected?.canonicalVerifierSha256, 'Explicit reviewed data identities required');
  const manifestPath = resolve(dataRoot, 'manifest.json'), manifestRaw = await readFile(manifestPath), canonicalRaw = await readFile(canonicalPath);
  assert.equal(sha(manifestRaw), expected.manifestSha256); assert.equal(sha(canonicalRaw), expected.canonicalSha256);
  const manifest = unseal(JSON.parse(manifestRaw)), canonical = JSON.parse(canonicalRaw), exclusionsRaw = await readFile(exclusionsPath);
  const exclusions = unseal(JSON.parse(exclusionsRaw));
  assert.equal(manifest.schema, 'lifeline-multiplayer-late-dataset-v1'); assert.equal(manifest.status, 'COMPLETE');
  assert.equal(manifest.identity, expected.datasetIdentity); assert.equal(canonical.identity, manifest.identity);
  assert.equal(canonical.status, 'PASS_LATE_DATA_CANONICAL_REPLAY_AND_DISJOINT_INPUTS');
  assert.equal(canonical.manifestSha256, expected.manifestSha256); assert.equal(canonical.verifierSha256, expected.canonicalVerifierSha256);
  assert.equal(canonical.trajectories, manifest.episodes.length); assert.equal(canonical.actions, manifest.actions);
  assert.equal(canonical.acceptedSamples, manifest.samples); assert(canonical.wholeTrajectorySplits && canonical.observationInputsDisjointAcrossAllAcceptedSamples);
  assert.equal(exclusions.schema, 'lifeline-teacher-cost-fit-exclusions-v1'); assert.equal(exclusions.selections.length, 4);
  assert.equal(resolve(exclusions.dataRoot), resolve(dataRoot));
  const files = { [manifestPath]: sha(manifestRaw), [resolve(canonicalPath)]: sha(canonicalRaw), [resolve(exclusionsPath)]: sha(exclusionsRaw) };
  // Only metadata for other splits is read; never open their episode contents.
  const train = [];
  for (const ref of manifest.episodes.filter(ref => ref.split === 'train')) {
    const path = resolve(dataRoot, ref.path), raw = await readFile(path); assert.equal(sha(raw), ref.sha256);
    const episode = unseal(JSON.parse(raw)); assert.equal(episode.split, 'train'); assert.equal(episode.id, ref.id);
    const coverage = canonical.coverage.find(row => row.id === ref.id); assert(coverage);
    assert.equal(coverage.actions, episode.actions.length); assert.equal(coverage.samples, episode.samples.length);
    files[path] = sha(raw); train.push({ ref, episode });
  }
  return { manifest, canonical, exclusions, files, train };
}

export function selectQualificationSamples(contract) {
  const excludedIds = new Set(contract.exclusions.selections.map(sample => sample.sampleId));
  const excludedInputs = new Set(contract.exclusions.selections.map(sample => sample.modelObservationHash));
  const trial = [], qualification = [], sourceGroups = [];
  for (const playerCount of [3, 4, 5, 6]) {
    const groups = contract.train.filter(row => row.episode.playerCount === playerCount)
      .sort((a, b) => a.episode.replica - b.episode.replica)
      .map(({ ref, episode }) => ({ ref, episode, samples: episode.samples
        .filter(sample => sample.schema === 'lifeline-multiplayer-late-state-v1' && sample.split === 'train' && sample.gridSize === 15 && sample.ply >= 96
          && !excludedIds.has(sample.sampleId) && !excludedInputs.has(sample.modelObservationHash))
        .sort((a, b) => a.ply - b.ply) })).filter(group => group.samples.length);
    assert(groups.length >= 2, 'Qualification requires two distinct train trajectories per player count');
    const selected = [];
    for (let round = 0; selected.length < 4; round++) {
      let available = false;
      for (const group of groups) {
        const sample = group.samples[round]; if (!sample) continue; available = true;
        const row = { sampleId: sample.sampleId, trajectoryId: sample.trajectoryId, playerCount, gridSize: sample.gridSize,
          split: sample.split, ply: sample.ply, replica: group.episode.replica, path: group.ref.path,
          episodeSha256: group.ref.sha256, sampleSha256: hashValue(sample), sourceStateSha256: hashValue(sample.state),
          stateHash: sample.stateHash, stateLegalHash: sample.stateLegalHash,
          modelObservationHash: sample.modelObservationHash, modelInputLegalHash: sample.modelInputLegalHash };
        selected.push(row); if (selected.length === 4) break;
      }
      assert(available, 'Insufficient fixed late train samples; never substitute another split or seed');
    }
    assert.notEqual(selected[0].trajectoryId, selected[1].trajectoryId);
    trial.push(...selected); qualification.push(...selected.slice(0, 2));
    sourceGroups.push({ playerCount, eligibleTrajectories: groups.length, trialTrajectories: new Set(selected.map(row => row.trajectoryId)).size });
  }
  assert.equal(new Set(trial.map(row => row.sampleId)).size, 16); assert.equal(new Set(qualification.map(row => row.trajectoryId)).size, 8);
  return { trial, qualification, sourceGroups };
}

export function rankLinear(runtime, engine, spec) {
  assert(Array.isArray(spec.weights) && spec.weights.length === 16 && spec.weights.every(Number.isFinite));
  const temperature = spec.temperature ?? 1; assert(Number.isFinite(temperature) && temperature > 0);
  return runtime.fastPolicyCandidates(engine, engine.currentPlayer).map(move => ({ point: [...move.point],
    score: move.features.reduce((sum, value, i) => sum + value * spec.weights[i], 0) / temperature }))
    .sort((a, b) => b.score - a.score || a.point[1] - b.point[1] || a.point[0] - b.point[0])[0]?.point ?? null;
}

export function canonicalEngine(runtime, state) {
  const engine = new runtime.GameEngine({ ...state, deferTerritoryUpdates: true });
  Object.assign(engine, { grid: new Map(state.gridEntries), edges: Object.fromEntries(engine.activePlayers.map(p => [p, new Set(state.edges[p])])),
    historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers), currentPlayer: state.currentPlayer,
    gameOver: state.gameOver, turnCount: state.turnCount, consecutiveSkips: state.consecutiveSkips, positionRevision: state.positionRevision,
    _territoryStateRevision: state.positionRevision, _territoryCacheRevision: -1, _isReplayingBatch: true });
  return engine;
}

export function terminalOutcome(runtime, engine, actor) {
  if (!engine.gameOver) return null;
  runtime.GameEngine.prototype._updateTerritories.call(engine);
  const scores = Object.fromEntries(engine.activePlayers.map(p => [p, engine.cachedTerritories[p].area]));
  const alive = engine.activePlayers.filter(p => !engine.resignedPlayers.has(p));
  const maximum = Math.max(...alive.map(p => scores[p])), winners = alive.filter(p => scores[p] === maximum);
  const shares = Object.fromEntries(engine.activePlayers.map(p => [p, winners.includes(p) ? 1 / winners.length : 0]));
  return { scores, winners, shares, actorShare: shares[actor] };
}

export function qualificationSummary(units) {
  assert.equal(units.length, 48);
  const byResponse = responses.map(response => {
    const selected = units.filter(unit => unit.response === response), sampleIds = [...new Set(selected.map(unit => unit.sampleId))]; assert.equal(sampleIds.length, 8);
    const paired = sampleIds.map(sampleId => {
      const rows = variants.map(variant => selected.find(row => row.sampleId === sampleId && row.variant === variant)); assert(rows.every(Boolean));
      const complete = rows.every(row => row.terminal && row.outcome !== null);
      return { sampleId, playerCount: rows[0].playerCount, complete,
        teacherMinusMedium: complete ? rows[0].outcome.actorShare - rows[1].outcome.actorShare : null,
        teacherMinusGnn: complete ? rows[0].outcome.actorShare - rows[2].outcome.actorShare : null };
    });
    const completed = paired.filter(row => row.complete), mean = key => completed.length ? completed.reduce((sum, row) => sum + row[key], 0) / completed.length : null;
    return { response, completePairs: completed.length, teacherMinusMedium: mean('teacherMinusMedium'), teacherMinusGnn: mean('teacherMinusGnn'), paired };
  });
  const checks = { all48NaturalTerminals: units.every(unit => unit.terminal && !unit.truncated && unit.outcome !== null),
    allPairedComparisonsComplete: byResponse.every(row => row.completePairs === 8),
    aboveMediumUnderEachResponse: byResponse.every(row => row.teacherMinusMedium !== null && row.teacherMinusMedium > 0),
    aboveGnnUnderEachResponse: byResponse.every(row => row.teacherMinusGnn !== null && row.teacherMinusGnn > 0) };
  return { checks, passed: Object.values(checks).every(Boolean), byResponse,
    naturalTerminals: units.filter(row => row.terminal).length, truncated: units.filter(row => row.truncated).length,
    boundary: 'Eight preselected train states, paired first choices and two fixed opponent-response policies. Development teacher qualification only, not independent heldout strength. Truncation has no score.' };
}
