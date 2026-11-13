import test from 'node:test';
import assert from 'node:assert/strict';
import { help, until, plain } from './helpers.mjs';
import { readerFlowLayout, drawReader } from '../src/help-ui.js';
import { createReaderCache } from '../src/reader-cache.js';
import { uiHarness } from './ui-harness.mjs';
import { TEXT } from '../src/i18n.js';

const noSpace = value => String(value).replace(/\s/g, '');
function canvasUi(language, width, height) {
  const texts = [], buttons = [], measure = { calls: 0 };
  const ctx = new Proxy({ font: '', measureText(value) {
    measure.calls++;
    const font = Number(this.font.match(/\d+/)?.[0] || 16);
    return { width: [...String(value)].reduce((n, c) => n + (/[^\u0000-\u007f]/.test(c) ? font : font * .55), 0) };
  } }, { get: (target, key) => key in target ? target[key] : () => {} });
  return { texts, buttons, measure, ui: { ctx, language, top: 136, metrics: { width, height, bottom: 24, dpr: 2 },
    text: (value, x, y) => texts.push({ value, x, y }), rect() {}, label: key => TEXT[language][key],
    button: (id, title, x, y, width, action, options) => buttons.push({ id, x, y, width, height: options?.height || 48, action }),
    guideImages: { get: () => ({ status: 'ready', image: { width: 1386, height: 1208 } }) } } };
}

test('both the compatibility rules and Essentials describe adjacent chains and actual-cut-only exemption', () => {
  for (const language of ['zh', 'en']) for (const kind of ['rules', 'rules-essential']) {
    const text = help.helpDocument(kind, language).flatMap(section => section.paragraphs).join(' ');
    assert.match(text, language === 'zh' ? /相邻链或簇/ : /adjacent chain or cluster/);
    assert.match(text, language === 'zh' ? /直线三连、折线三连和.*小三角形/ : /Straight chains, bent chains and the smallest triangle/i);
    assert.match(text, language === 'zh' ? /只有本次落子实际切断敌方连线时/ : /Only a placement that actually cuts an enemy link/i);
  }
});

test('continuous layout preserves every paragraph, heading, diagram and direct target across both languages', () => {
  for (const language of ['zh', 'en']) for (const [width, height] of [[320, 568], [390, 844], [430, 932]]) {
    const h = canvasUi(language, width, height);
    for (const kind of ['rules-essential', 'rules-war', 'rules-math', 'why-code', 'why-talk', 'credits', 'privacy', 'controls', 'ladder']) {
      const sections = help.helpDocument(kind, language, true);
      const layout = readerFlowLayout(h.ui, sections, kind);
      const body = sections.filter(section => !section.entries);
      assert.deepEqual(layout.anchors.map(anchor => anchor.id), body.map(section => section.id));
      assert.deepEqual(layout.contentsRows.map(row => row.id), body.map(section => section.id));
      assert.equal(layout.rows.filter(row => row.type === 'image').length, body.filter(section => section.image).length);
      for (let index = 0; index < body.length; index++) {
        const offset = layout.anchors[index].offset, end = layout.anchors[index + 1]?.offset ?? Infinity;
        const text = layout.rows.filter(row => row.type === 'text' && row.y >= offset && row.y < end).map(row => row.text).join('');
        assert.equal(noSpace(text), noSpace(body[index].title + body[index].paragraphs.join('')), `${language}/${width}/${kind}/${body[index].id}`);
      }
      assert.ok(layout.viewport.height >= 52);
      assert.ok(layout.font >= 16);
    }
  }
});

test('continuous controls and all contents targets remain visible, nonoverlapping and inside safe areas', () => {
  for (const language of ['zh', 'en']) for (const [width, height] of [[320, 568], [390, 844], [430, 932]]) {
    for (const kind of ['rules-essential', 'rules-math', 'why-code', 'credits', 'privacy']) {
      const first = canvasUi(language, width, height);
      const sections = help.helpDocument(kind, language, true), layout = readerFlowLayout(first.ui, sections, kind);
      for (const contents of kind === 'credits' ? [false] : [false, true]) {
        const maximum = Math.max(0, (contents ? layout.contentsHeight : layout.height) - layout.viewport.height);
        for (const fraction of [0, .25, .5, .9, 1]) {
          const h = canvasUi(language, width, height);
          let target;
          drawReader(h.ui, { layout, sections, kind, continuous: true, contents, scroll: maximum * fraction, canPractice: true, onlineEnabled: true },
            { back() {}, scroll() {}, practice() {}, contents() {}, deleteAccount() {}, jump(value) { target = value; } });
          for (const button of h.buttons) {
            assert.ok(button.height >= 44);
            assert.ok(button.x >= 0 && button.x + button.width <= width && button.y >= h.ui.top
              && button.y + button.height <= height - 24, `${language}/${kind}/${button.id}`);
            if (button.id.startsWith('reader-section-')) {
              button.action();
              assert.equal(target, layout.anchors.find(anchor => `reader-section-${anchor.id}` === button.id).offset);
            }
          }
          for (let i = 0; i < h.buttons.length; i++) for (let j = i + 1; j < h.buttons.length; j++) {
            const a = h.buttons[i], b = h.buttons[j];
            assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
              `${kind}: ${a.id}/${b.id} overlap`);
          }
          assert.ok(h.texts.every(item => typeof item.value === 'string'));
        }
      }
    }
  }
});

test('actual app reaches the final credit by touch or wheel and returns with the full game intact', async () => {
  for (const language of ['zh', 'en']) for (const method of ['touch', 'wheel']) {
    let wheel;
    const h = uiHarness({ language, platformOverrides: { wheel(callback) { wheel = callback; } } });
    try {
      await until(() => h.app.session.snapshot && !h.app.session.busy);
      const before = { hash: h.app.session.stateHash, actions: plain(h.app.session.actions) };
      await h.tap('cabin-guide'); await h.scrollTo('guide-credits'); await h.tap('guide-credits');
      assert.equal(h.app.getButtons().some(button => button.id === 'reader-next' || button.id === 'reader-prev'), false);
      const x = 195, y = 400;
      if (method === 'wheel') wheel({ clientX: x, clientY: y, deltaY: 50000, deltaMode: 0 });
      else {
        h.p.callbacks.start({ touches: [{ clientX: x, clientY: y }] });
        h.p.callbacks.move({ touches: [{ clientX: x, clientY: y - 50000 }] });
        h.p.callbacks.end({ touches: [], changedTouches: [{ clientX: x, clientY: y - 50000 }] });
      }
      await h.render();
      assert.ok(h.texts.some(value => value.includes(language === 'zh' ? '内测用户' : 'Beta Testers')));
      assert.ok(h.texts.some(value => value.includes('jhd')), 'the last contributor remains reachable');
      await h.tap('reader-back');
      assert.equal(h.app.getCabin(), 'guide');
      assert.equal(h.app.session.stateHash, before.hash);
      assert.deepEqual(plain(h.app.session.actions), before.actions);
    } finally { h.app.dispose(); }
  }
});

test('actual long-article contents jump and return retain scroll position without changing the game', async () => {
  const h = uiHarness();
  try {
    await until(() => h.app.session.snapshot && !h.app.session.busy);
    const hash = h.app.session.stateHash;
    await h.tap('cabin-guide'); await h.tap('guide-rules-math');
    await h.tap('reader-next'); await h.tap('reader-next');
    const before = [...h.texts];
    await h.tap('reader-contents');
    assert.ok(h.app.getButtons().some(button => button.id.startsWith('reader-section-')));
    await h.tap('reader-back');
    assert.deepEqual(h.texts, before, 'returning from contents restores the exact reading offset');
    await h.tap('reader-contents');
    const entry = h.app.getButtons().find(button => button.id.startsWith('reader-section-'));
    await h.tap(entry.id);
    assert.ok(h.app.getButtons().some(button => button.id === 'reader-next'));
    assert.equal(h.app.session.stateHash, hash);
  } finally { h.app.dispose(); }
});

test('continuous reading cache reuses measured lines and invalidates on mode or viewport changes', () => {
  const h = canvasUi('zh', 390, 844), cache = createReaderCache(help.helpDocument);
  const first = cache.get(h.ui, 'rules-math', true, true);
  h.measure.calls = 0;
  assert.equal(cache.get({ ...h.ui, metrics: { ...h.ui.metrics } }, 'rules-math', true, true).layout, first.layout);
  assert.equal(h.measure.calls, 0);
  h.ui.metrics.width = 320;
  assert.notEqual(cache.get(h.ui, 'rules-math', true, true).layout, first.layout);
  assert.ok(h.measure.calls > 1000);
  const paged = cache.get(h.ui, 'rules-math', true);
  assert.ok(paged.layout.pages.length);
  assert.equal(paged.layout.rows, undefined);
});
