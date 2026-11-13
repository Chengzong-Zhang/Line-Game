// One semantic block model: TeX/code on the Web, readable plain text on Canvas.
export const p = (zh, en) => ({ kind: 'paragraph', text: { zh, en } });
export const m = (tex, plain) => ({ kind: 'math', tex, plain });
export const c = (code, language = 'text', source = null) => ({ kind: 'code', code, language, source });
export const s = (id, zh, en, blocks) => ({ id, title: { zh, en }, blocks });
export const ch = (id, zh, en, overview, sections) => ({ id, title: { zh, en }, overview, sections });
export function getGuideChapterLinks(blocks = []) {
  // A paper has one heading1 title; its chapter navigation starts at heading2.
  for (const type of ['heading1', 'heading2', 'heading3', 'callout']) {
    const seen = new Set();
    const links = blocks.filter(block => {
      if (block?.type !== type || !block.id || seen.has(block.id)) return false;
      seen.add(block.id);
      return true;
    });
    if (links.length > 1) return links;
  }
  return [];
}
let letterOrNumber;
try {
  // Construct at runtime so older WeChat engines can load this module.
  letterOrNumber = new RegExp('^[\\p{L}\\p{N}]$', 'u');
} catch (_) {
  letterOrNumber = /^[A-Za-z0-9\u00c0-\u024f\u0400-\u052f\u0600-\u06ff\u0900-\u097f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]$/u;
}
export function isGuideAnchorId(id) {
  return typeof id === 'string' && id.length > 0
    && [...id].every(character => character === '_' || character === '-' || letterOrNumber.test(character));
}
export function guideHeadingId(title) {
  if (/^(第四章\s+拓扑棋盘：|IV\.\s+Topology boards:)/i.test(String(title))) return 'rulesMath-topology';
  if (String(title) === '数学视角：LIFELINE 的形式模型与理论分析') return '抽象废话版lifeline-的形式模型与理论分析';
  return [...String(title).toLowerCase()]
    .filter(character => character === '_' || character === '-' || /\s/u.test(character) || letterOrNumber.test(character))
    .join('').trim().replace(/\s+/g, '-');
}
export function blockText(block, language) {
  return block.kind === 'math' ? block.plain : block.kind === 'code' ? block.code : block.text[language];
}
export function blockMarkdown(block, language) {
  if (block.kind === 'math') return `$$\n${block.tex}\n$$`;
  if (block.kind === 'code') return `\`\`\`${block.language}\n${block.code}\n\`\`\``;
  return block.text[language];
}

// Break long prose at complete sentences while leaving formulas and code intact.
export function guideReadingParagraphs(text) {
  const source = String(text);
  const limit = /[\u3400-\u9fff]/u.test(source) ? 120 : 280;
  if (source.length <= limit || /[`$\\\n]/u.test(source)) return [source];
  const sentences = source.match(/[^。！？.!?]*(?:[。！？]+|[.!?]+(?:\s+|$)|$)/gu)?.filter(Boolean) || [source];
  const paragraphs = [];
  let paragraph = '';
  for (const sentence of sentences) {
    if (paragraph && paragraph.length + sentence.length > limit) {
      paragraphs.push(paragraph.trim());
      paragraph = '';
    }
    paragraph += sentence;
  }
  if (paragraph.trim()) paragraphs.push(paragraph.trim());
  // A decimal or a model name may contain punctuation that is not a sentence.
  return paragraphs.join('').replace(/\s/g, '') === source.replace(/\s/g, '') ? paragraphs : [source];
}
