import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { help } from './helpers.mjs';
import { readingLines, readerFlowLayout } from '../src/help-ui.js';

const canvasModule = path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@napi-rs/canvas/index.js');
const noSpace = text => String(text).replace(/\s/g, '');

test('reader wrapping selects the exact weight, size and fallback families used by the production text renderer', () => {
  const fonts = [];
  const ctx = { font: '', measureText(text) { fonts.push(this.font); return { width: String(text).length * 8 }; } };
  readingLines(ctx, 'A heading that needs measuring', 120, 19, 'bold');
  assert.ok(fonts.length);
  assert.ok(fonts.every(font => font === 'bold 19px sans-serif, Emoji'));
  fonts.length = 0;
  readingLines(ctx, 'Ordinary paragraph', 120, 17);
  assert.ok(fonts.every(font => font === 'normal 17px sans-serif, Emoji'));
});

test('real Canvas keeps the former 320px English topology heading complete inside its allocated text width', { skip: !fs.existsSync(canvasModule) }, async () => {
  const { createCanvas } = await import(pathToFileURL(canvasModule).href);
  const ctx = createCanvas(320, 568).getContext('2d');
  const title = '4.8 Topology does not specify straightness';
  const lines = readingLines(ctx, title, 256, 19, 'bold');
  assert.equal(noSpace(lines.join('')), noSpace(title));
  ctx.font = 'bold 19px sans-serif, Emoji';
  assert.ok(lines.every(line => ctx.measureText(line).width <= 256 + .01),
    'the actual bold font must fit every measured heading line');
});

test('real Canvas fits every continuous title, paragraph and contents entry at all supported phone widths', { skip: !fs.existsSync(canvasModule) }, async () => {
  const { createCanvas } = await import(pathToFileURL(canvasModule).href);
  const clipped = [];
  for (const language of ['zh', 'en']) for (const width of [320, 390, 430]) {
    const ctx = createCanvas(width, 568).getContext('2d');
    for (const kind of ['rules-essential', 'rules-war', 'rules-math', 'why-code', 'why-talk', 'credits', 'privacy', 'controls', 'ladder']) {
      const sections = help.helpDocument(kind, language, true);
      const ui = { ctx, language, top: 136, metrics: { width, height: 568, bottom: 24, dpr: 2 } };
      const layout = readerFlowLayout(ui, sections, kind);
      for (const row of layout.rows.filter(row => row.type === 'text')) {
        ctx.font = `${row.weight} ${row.font}px sans-serif, Emoji`;
        const actualWidth = ctx.measureText(row.text).width;
        const availableWidth = layout.viewport.x + layout.viewport.width - row.x;
        if (actualWidth > availableWidth + .01) clipped.push({ language, width, kind, text: row.text,
          font: ctx.font, actualWidth, availableWidth });
      }
      for (const entry of layout.contentsRows) {
        ctx.font = `${entry.level === 2 ? 'bold' : 'normal'} 16px sans-serif, Emoji`;
        for (const line of entry.lines) {
          const actualWidth = ctx.measureText(line).width, availableWidth = layout.viewport.x + layout.viewport.width - 44;
          if (actualWidth > availableWidth + .01) clipped.push({ language, width, kind, title: entry.title,
            text: line, font: ctx.font, actualWidth, availableWidth });
        }
      }
      const body = sections.filter(section => !section.entries);
      for (let i = 0; i < body.length; i++) {
        const start = layout.anchors[i].offset, end = layout.anchors[i + 1]?.offset ?? Infinity;
        const text = layout.rows.filter(row => row.type === 'text' && row.y >= start && row.y < end).map(row => row.text).join('');
        assert.equal(noSpace(text), noSpace(body[i].title + body[i].paragraphs.join('')));
        assert.equal(noSpace(layout.contentsRows[i].lines.join('')), noSpace(body[i].title));
      }
      assert.equal(layout.rows.filter(row => row.type === 'image').length, body.filter(section => section.image).length);
    }
  }
  assert.deepEqual(clipped, [], 'actual bold and normal glyph widths must stay inside the reading clip');
});
