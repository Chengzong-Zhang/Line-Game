// One semantic block model: TeX/code on the Web, readable plain text on Canvas.
export const p = (zh, en) => ({ kind: 'paragraph', text: { zh, en } });
export const m = (tex, plain) => ({ kind: 'math', tex, plain });
export const c = (code, language = 'text', source = null) => ({ kind: 'code', code, language, source });
export const s = (id, zh, en, blocks) => ({ id, title: { zh, en }, blocks });
export const ch = (id, zh, en, overview, sections) => ({ id, title: { zh, en }, overview, sections });
export function guideHeadingId(title) {
  return String(title).toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-');
}
export function blockText(block, language) {
  return block.kind === 'math' ? block.plain : block.kind === 'code' ? block.code : block.text[language];
}
export function blockMarkdown(block, language) {
  if (block.kind === 'math') return `$$\n${block.tex}\n$$`;
  if (block.kind === 'code') return `\`\`\`${block.language}\n${block.code}\n\`\`\``;
  return block.text[language];
}
