import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sut } from './helpers.mjs';
import { errorText, TEXT } from '../src/i18n.js';

test('native import explicitly routes historical Web connections to Web read-only review', async () => {
  const document = JSON.parse(await readFile(new URL('../../../web/web前端/tests/fixtures/replay-legacy-actor-crawl-v1.json', import.meta.url), 'utf8'));
  const original = JSON.stringify(document);
  const result = await sut.handleWorkerMessage({ id: 'legacy-connection-import', kind: 'IMPORT_REPLAY',
    payload: { text: original }, context: {} });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'REPLAY_LEGACY_CONNECTION_WEB_ONLY');
  assert.equal(JSON.stringify(document), original);
  assert.match(errorText(result.error, TEXT.zh), /历史连接规则.*网页/);
  assert.match(errorText(result.error, TEXT.en), /historical connection.*Web/i);
});

test('native import still accepts current explicitly versioned ordinary replays', async () => {
  const settings = sut.settingsFor(5, 3);
  const document = await sut.createReplayDocument(settings, [{ type: 'move', point: [1, 0] }], sut.checksum);
  assert.equal(document.engineBuild.connectionRulesVersion, 'all-player-crawl-v2');
  const result = await sut.handleWorkerMessage({ id: 'current-connection-import', kind: 'IMPORT_REPLAY',
    payload: { text: JSON.stringify(document) }, context: {} });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.result.actions.length, 1);
});
