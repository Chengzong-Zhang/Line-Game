// Local synthetic evidence only. Never submit these records to production.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [miniRoot, oldPackage] = process.argv.slice(2);
const source = name => pathToFileURL(resolve(miniRoot, name)).href;
const previous = name => pathToFileURL(resolve(oldPackage, 'service', name)).href;
const oldSchema = await import(previous('web/tools/training_contribution_schema.mjs'));
const newSchema = await import(source('web/tools/training_contribution_schema.mjs'));
const oldValidator = await import(previous('web/tools/validate_contribution.mjs'));
const newValidator = await import(source('web/tools/validate_contribution.mjs'));
const { syntheticV2Contribution } = await import(source('web/web前端/tests/fixtures/create-training-v2-fixture.mjs'));
const { canonicalize, createReplayDocument } = await import(source('web/web前端/ReplayCodec.js'));
const tiers = ['multiplayer-easy-v1', 'multiplayer-medium-v1', 'multiplayer-hard-v1'];
const colors = ['BLACK', 'WHITE', 'PURPLE', 'GREEN', 'ORANGE', 'CYAN'];
const digest = value => createHash('sha256').update(canonicalize(value)).digest('hex');
const withoutSources = ({ engine_sources, ...rest }) => rest;
const contextFor = (config, profile) => ({ source: 'local', actors: Object.fromEntries(
  colors.slice(0, config.playerCount).map(color => [color, color === 'WHITE' && profile !== 'human'
    ? { kind: 'ai', profile } : { kind: 'human' }])), mixedProfiles: false,
  hintsEnabled: false, undo: { enabled: false, maxCount: 3, usedCount: 0 } });
let matrices = 0, legacyContexts = 0, newAccepted = 0, newRejected = 0;
for (let playerCount = 2; playerCount <= 6; playerCount++) {
  for (const boardShape of ['triangle', 'hexagon']) for (let gridSize = 5; gridSize <= 15; gridSize++) {
    const config = { playerCount, boardShape, gridSize, rulesVersion: 'territory-v2', hintEnabled: false };
    const prior = oldSchema.contributionProfileChoices(config);
    assert.deepEqual(newSchema.contributionProfileChoices(config).filter(p => !tiers.includes(p)), prior);
    matrices++;
    for (const profile of prior) {
      const context = contextFor(config, profile);
      assert.deepEqual(newSchema.normalizeV2Context(context, config), oldSchema.normalizeV2Context(context, config));
      legacyContexts++;
    }
    for (const profile of [...tiers, 'multiplayer-ultimate-v1']) {
      const permitted = playerCount >= 3 && profile !== 'multiplayer-ultimate-v1'
        && (profile !== 'multiplayer-medium-v1' || boardShape === (playerCount === 3 ? 'triangle' : 'hexagon'));
      const context = contextFor(config, profile);
      assert.throws(() => oldSchema.normalizeV2Context(context, config));
      if (permitted) {
        assert.deepEqual(newSchema.normalizeV2Context(context, config), context); newAccepted++;
      } else { assert.throws(() => newSchema.normalizeV2Context(context, config)); newRejected++; }
    }
  }
}
assert.deepEqual([matrices, legacyContexts, newAccepted, newRejected], [110, 460, 220, 220]);

const fixtures = JSON.parse(await readFile(resolve(oldPackage, 'synthetic-fixtures.json'), 'utf8'));
assert.deepEqual(fixtures.map(p => p.version), [1, 2, 2, 2, 2, 2]);
const legacyHashes = [];
for (const payload of fixtures) {
  const old = await oldValidator.validateContribution(payload), current = await newValidator.validateContribution(payload);
  assert.deepEqual(withoutSources(current), withoutSources(old));
  if (payload.version === 1) assert.deepEqual(current.engine_sources, old.engine_sources);
  else assert.deepEqual(Object.keys(current.engine_sources).filter(key => current.engine_sources[key] !== old.engine_sources[key]),
    ['training_contribution_schema.mjs']);
  legacyHashes.push({ payloadSha256: digest(payload), canonicalOutputSha256: digest(withoutSources(current)), gameId: current.game_id });
}
const tierRows = [], ids = new Set(legacyHashes.map(row => row.gameId));
let negativeReplayChecks = 0;
const dimensions = [];
for (const playerCount of [3, 4, 5, 6]) for (const boardShape of ['triangle', 'hexagon']) {
  dimensions.push({ playerCount, boardShape, gridSize: 5 });
}
dimensions.push({ playerCount: 3, boardShape: 'triangle', gridSize: 15 },
  { playerCount: 6, boardShape: 'hexagon', gridSize: 15 });
for (const config of dimensions) for (const [index, profile] of tiers.entries()) {
  const permitted = profile !== 'multiplayer-medium-v1'
    || config.boardShape === (config.playerCount === 3 ? 'triangle' : 'hexagon');
  const payload = await syntheticV2Contribution({ ...config, profile, moves: index + 2 });
  // Some small boards terminate before the requested move count. Bind each
  // fixture to a distinct valid timer setting so different declared AI seats
  // are separate games, while deliberately retaining conflict tests later.
  payload.replay = await createReplayDocument({ ...payload.replay.config,
    turnTimeLimitSeconds: 75 + tierRows.length }, payload.replay.actions);
  await assert.rejects(oldValidator.validateContribution(payload));
  if (!permitted) { await assert.rejects(newValidator.validateContribution(payload)); negativeReplayChecks++; continue; }
  const verified = await newValidator.validateContribution(payload);
  const human = structuredClone(payload); human.context.actors.WHITE = { kind: 'human' };
  const baseline = await oldValidator.validateContribution(human);
  assert.deepEqual(verified.replay, baseline.replay); assert.equal(verified.game_id, baseline.game_id);
  assert.equal(verified.context.actors.WHITE.profile, profile);
  assert.ok(!ids.has(verified.game_id), 'Synthetic games need unique canonical actions/config'); ids.add(verified.game_id);
  const extra = structuredClone(payload); extra.context.actors.WHITE.nickname = 'PRIVATE';
  await assert.rejects(newValidator.validateContribution(extra)); negativeReplayChecks++;
  const forged = structuredClone(payload); forged.replay.terminal.winner = 'FAKE';
  await assert.rejects(newValidator.validateContribution(forged)); negativeReplayChecks++;
  tierRows.push({ ...config, profile, gameId: verified.game_id }); fixtures.push(payload);
}
assert.equal(tierRows.length, 26); assert.equal(fixtures.length, 32);
process.stdout.write(JSON.stringify({ fixtures, checks: { status: 'PASS_SCHEMA_AND_AUTHORITATIVE_REPLAY_DELTA',
  legacyProfileMatrices: matrices, legacyContexts, permittedTierContexts: newAccepted, rejectedTierContexts: newRejected,
  preservedLegacyReplayFixtures: legacyHashes, acceptedTierReplayFixtures: tierRows,
  oldPackageRejectedNewTierReplays: tierRows.length, negativeReplayChecks,
  fixtureCounts: { total: 32, v1: 1, v2: 31 }, productionRequests: 0 } }));
