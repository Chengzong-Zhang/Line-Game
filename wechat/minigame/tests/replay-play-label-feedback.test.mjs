import test from 'node:test';
import assert from 'node:assert/strict';
import { drawReplayTransport } from '../src/replay-ui.js';

test('playback has an explicit localized label distinct from next-step navigation', () => {
  for (const language of ['zh', 'en']) for (const playing of [false, true]) {
    const buttons = [];
    const labels = language === 'zh' ? { playReplay: '播放', pauseReplay: '暂停' }
      : { playReplay: 'Play', pauseReplay: 'Pause' };
    const ui = {
      metrics: { width: 390 },
      language,
      label: key => labels[key],
      button: (id, label) => buttons.push({ id, label }),
      seekBar() {},
      ctx: { fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {} },
    };
    drawReplayTransport(ui, { cursor: 1, total: 3, playing, busy: false, interval: 1000 },
      { seek() {}, toggle() {}, speed() {} }, 100);
    const playback = buttons.find(button => button.id === 'replay-play');
    const nextStep = buttons.find(button => button.id === 'replay-next');
    assert.equal(playback.label, labels[playing ? 'pauseReplay' : 'playReplay']);
    assert.notEqual(playback.label, nextStep.label);
  }
});
