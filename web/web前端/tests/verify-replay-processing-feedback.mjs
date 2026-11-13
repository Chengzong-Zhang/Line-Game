import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { canonicalize, createReplayDocument, validateReplayDocument } from '../ReplayCodec.js';
const fixture = JSON.parse(await readFile(new URL('./fixtures/replay-cut-case.json', import.meta.url), 'utf8'));
const actions = fixture.actions.map(event => ({ type: event.type, player: event.actor, point: event.point }));
let hashCalls = 0;
const hash = value => { hashCalls++; return `sha256:${createHash('sha256').update(canonicalize(value)).digest('hex')}`; };
const document = await createReplayDocument(fixture.config, actions, {}, hash);
assert.equal(hashCalls, 2 * actions.length + 2, 'export must reuse the already computed state commitments');
hashCalls = 0;
assert.equal((await validateReplayDocument(document, hash)).success, true);
assert.equal(hashCalls, 2 * actions.length + 2, 'validation must reuse the verified preceding state commitment');
const missingEffects = structuredClone(document);
delete missingEffects.actions[0].effects;
const rejected = await validateReplayDocument(missingEffects);
assert.equal(rejected.success, false);
assert.equal(rejected.eventSeq, 1);
assert.match(rejected.reason, /事件效果/);
const abort = new AbortController();
const progress = [];
await assert.rejects(createReplayDocument(fixture.config, actions, {
  signal: abort.signal,
  onProgress: state => { progress.push(state); if (state.completed === 1) abort.abort(); },
}), { name: 'AbortError' });
assert.equal(progress.at(-1).completed, 1);
assert.equal(progress.at(-1).total, actions.length);
assert.equal((await validateReplayDocument(document)).success, true, 'cancelling a separate operation preserves the earlier file');
console.log('PASS replay hash reuse, precise rejection, cancellation and progress');
