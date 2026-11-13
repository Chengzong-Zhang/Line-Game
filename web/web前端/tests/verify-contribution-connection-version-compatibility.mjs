import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { canonicalize, createReplayDocument, validateReplayDocument } from '../ReplayCodec.js';
import { validateContribution } from '../../tools/validate_contribution.mjs';
import { contributionContext, CONTRIBUTION_V4_POLICY } from '../../../wechat/minigame/src/training-contribution.js';

const hash = value => `sha256:${createHash('sha256').update(canonicalize(value)).digest('hex')}`;
const fixture = JSON.parse(await readFile(new URL('./fixtures/contribution-current-connections-unversioned-r4.json', import.meta.url), 'utf8'));
const original = JSON.stringify(fixture);
const old = await validateContribution(fixture);
assert.deepEqual(old.replay, fixture.replay, 'actual old collector export retains its original document and commitments');
assert.equal(JSON.stringify(fixture), original, 'validation preserves the client input');
const currentReplay = await createReplayDocument(fixture.replay.config, fixture.replay.actions);
assert.equal(currentReplay.engineBuild.connectionRulesVersion, 'all-player-crawl-v2');
const current = await validateContribution({ ...fixture, replay: currentReplay });
assert.deepEqual(current.replay, currentReplay);
assert.equal(current.game_id, old.game_id, 'additive build metadata preserves the gameplay identity');

const settingsV3 = { ...fixture.replay.config, rulesVersion: 'territory-v3' };
const replayV3 = await createReplayDocument(settingsV3, fixture.replay.actions);
const contextV4 = contributionContext({ settings: settingsV3, controllerFor: () => 'human', undoUsage: { usedCount: 0 } }, 4);
const payloadV4 = { format: fixture.format, version: 4, consent: true,
  consent_policy: CONTRIBUTION_V4_POLICY, replay: replayV3, context: contextV4 };
assert.deepEqual((await validateContribution(payloadV4)).replay, replayV3);
const oldV3 = structuredClone(replayV3);
delete oldV3.engineBuild.connectionRulesVersion;
oldV3.integrity.canonicalDocumentHash = hash({ ...oldV3,
  integrity: { ...oldV3.integrity, canonicalDocumentHash: null } });
assert.deepEqual((await validateContribution({ ...payloadV4, replay: oldV3 })).replay, oldV3,
  'protocol 4 ordinary replays retain the same historical metadata contract');

function reseal(document) {
  let previous = 'GENESIS';
  for (const event of document.actions) {
    event.prevEventHash = previous;
    const { eventHash, ...body } = event;
    previous = event.eventHash = hash(body);
  }
  document.integrity.finalEventHash = document.actions.length ? previous : null;
  document.integrity.canonicalDocumentHash = hash({ ...document,
    integrity: { ...document.integrity, canonicalDocumentHash: null } });
  return document;
}

for (const mutation of ['unknown-version', 'effects', 'actor', 'terminal', 'missing-document-hash']) {
  const altered = structuredClone(fixture);
  if (mutation === 'unknown-version') altered.replay.engineBuild.connectionRulesVersion = 'unrecognized-version';
  if (mutation === 'effects') altered.replay.actions[0].effects.territoryDelta.BLACK += 1;
  if (mutation === 'actor') altered.replay.actions[0].actor = 'WHITE';
  if (mutation === 'terminal') altered.replay.terminal.winner = 'BLACK';
  reseal(altered.replay);
  if (mutation === 'missing-document-hash') delete altered.replay.integrity.canonicalDocumentHash;
  await assert.rejects(validateContribution(altered), `${mutation}: public rehashing cannot bypass authoritative replay`);
}
await assert.rejects(validateContribution({ ...fixture, consent: false }));
await assert.rejects(validateContribution({ ...fixture, extra: true }));
const historical = JSON.parse(await readFile(new URL('./fixtures/replay-legacy-actor-crawl-v1.json', import.meta.url), 'utf8'));
assert.equal((await validateReplayDocument(historical)).connectionRulesVersion, 'actor-only-crawl-v1');
await assert.rejects(validateContribution({ ...fixture, replay: historical }), /Historical connection|历史连线/);
for (const declared of ['actor-only-crawl-v1', 'all-player-crawl-v2']) {
  const replay = structuredClone(historical);
  replay.engineBuild.connectionRulesVersion = declared;
  await assert.rejects(validateContribution({ ...fixture, replay: reseal(replay) }));
}
console.log('PASS old and current ordinary contribution commitments, protocol 4 metadata compatibility, consent, tampering and historical-only rejection');
