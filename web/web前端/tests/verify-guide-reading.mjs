import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { guideReadingParagraphs, getGuideChapterLinks, guideHeadingId } from '../GuideArticleFormat.js';
import { parseGuideMarkdown, getGuideMarkdown } from '../GuideContent.js';
import { guideChapters } from '../GuideImplementation.js';

const noSpace = value => String(value).replace(/\s/g, '');
for (const language of ['zh', 'en']) {
  const file = new URL(`../guide/Thanks${language === 'en' ? '.en' : ''}.md`, import.meta.url);
  const source = (await fs.readFile(file, 'utf8')).trim();
  assert.equal(getGuideMarkdown('thanks', language).trim(), source, 'offline fallback retains every current credit');
  const rows = parseGuideMarkdown(source);
  assert.equal(rows.length, source.split(/\r?\n/).filter(Boolean).length);
  assert.ok(rows.every(row => row.type === 'meta'));
  for (const kind of ['rulesEssential', 'rulesWar']) {
    const blocks = parseGuideMarkdown(getGuideMarkdown(kind, language));
    assert.equal(blocks.filter(block => block.type === 'image').length, 5);
    const links = getGuideChapterLinks(blocks);
    assert.ok(links.length >= 4, 'readers can jump directly to core rule sections');
    assert.equal(new Set(links.map(link => link.id)).size, links.length);
    assert.ok(blocks.filter(block => block.type === 'paragraph').length >= 12, 'readable short paragraphs carry substantive rules');
  }
  for (const kind of ['rulesMath', 'whyCode']) {
    const chapters = guideChapters(kind);
    assert.equal(chapters.length, 4);
    for (const chapter of chapters) for (const section of chapter.sections) for (const block of section.blocks) {
      if (block.kind !== 'paragraph') continue;
      const parts = guideReadingParagraphs(block.text[language]);
      assert.equal(noSpace(parts.join('')), noSpace(block.text[language]), 'prose reflow preserves every original character');
    }
  }
}
assert.equal(guideHeadingId('数学视角：LIFELINE 的形式模型与理论分析'), guideHeadingId('抽象废话版：LIFELINE 的形式模型与理论分析'));
for (const source of ['带公式 $a_i=3.14$ 的长段落。'.repeat(12), 'read `module.name()` before continuing. '.repeat(20)]) {
  assert.deepEqual(guideReadingParagraphs(source), [source], 'inline mathematical and code notation keeps its complete token boundary');
}
console.log('verify-guide-reading: PASS (bilingual current credits, short rule paragraphs, direct sections, complete chapter prose and legacy title anchor)');
