import { guideReadingParagraphs } from '../../../web/web前端/GuideArticleFormat.js';

// The same document is measured once for continuous reading and direct chapter jumps.
export function readerFlowLayout(ui, sections, kind, readingLines) {
  const { width, height, bottom } = ui.metrics;
  const credits = kind === 'credits';
  const font = ui.language === 'en' ? 16 : 17;
  const lineHeight = font + 10;
  const footer = height - bottom - (credits ? 58 : 160);
  const viewport = { x: 24, y: ui.top + 65, width: width - 48, height: Math.max(52, footer - ui.top - 81) };
  const textWidth = Math.min(width - 64, 720);
  const textX = (width - textWidth) / 2;
  const rows = [], anchors = [], contentsRows = [];
  let y = 8, contentsY = 8;
  const addText = (value, rowFont, color, weight, gap = 0) => {
    for (const line of readingLines(ui.ctx, value, textWidth, rowFont, weight)) {
      rows.push({ type: 'text', text: line, x: textX, y, height: lineHeight, font: rowFont, color, weight });
      y += lineHeight;
    }
    y += gap;
  };
  for (const section of sections) {
    if (section.entries) continue;
    const anchor = { id: section.id, title: section.title, offset: y, lesson: section.lesson, level: section.level };
    anchors.push(anchor);
    const lines = readingLines(ui.ctx, section.title, textWidth - 24, 16, section.level === 2 ? 'bold' : 'normal');
    const entryHeight = Math.max(48, lines.length * 26 + 16);
    contentsRows.push({ ...anchor, lines, y: contentsY, height: entryHeight });
    contentsY += entryHeight + 8;
    addText(section.title, credits ? 13 : section.level === 2 ? 21 : 19, credits ? '#4aa8ff' : '#eaf2ff', 'bold', 8);
    for (const paragraph of section.paragraphs) {
      for (const part of guideReadingParagraphs(paragraph)) addText(part, font, '#eaf2ff', 'normal', 14);
    }
    if (section.image) {
      const imageHeight = Math.min(420, textWidth * 0.88);
      rows.push({ type: 'image', image: section.image, x: textX, y, width: textWidth, height: imageHeight });
      y += imageHeight + 18;
    }
    y += credits ? 22 : 28;
  }
  return { font, lineHeight, footer, viewport, rows, anchors, height: y,
    contentsRows, contentsHeight: contentsY + 8 };
}

export function drawFlowReader(ui, state, actions, layout, title, readingLines) {
  const { width } = ui.metrics;
  const { viewport, anchors, footer } = layout;
  const credits = state.kind === 'credits', contents = Boolean(state.contents);
  const contentHeight = contents ? layout.contentsHeight : layout.height;
  const maxScroll = Math.max(0, contentHeight - viewport.height);
  const scroll = Math.max(0, Math.min(maxScroll, state.scroll || 0));
  let index = 0;
  for (let i = 0; i < anchors.length; i++) if (anchors[i].offset <= scroll + 12) index = i;
  const current = anchors[index];
  ui.text(contents ? (ui.language === 'en' ? 'Contents' : '目录') : title,
    24, ui.top + 4, credits ? 27 : 23, '#eaf2ff', 'left', 'bold');
  ui.text(ui.language === 'en' ? 'Scroll to read' : '上下滑动阅读', 24, ui.top + 36, 12, '#a6b6cc');
  if (maxScroll) ui.text(`${Math.round(scroll / maxScroll * 100)}%`, width - 24, ui.top + 36, 12, '#a6b6cc', 'right');
  ui.rect(20, viewport.y - 8, width - 40, viewport.height + 8, 12, '#0e1929');
  ui.ctx.save(); ui.ctx.beginPath(); ui.ctx.rect(viewport.x, viewport.y, viewport.width, viewport.height); ui.ctx.clip();
  if (contents) {
    for (const entry of layout.contentsRows) {
      const y = viewport.y + entry.y - scroll;
      if (y < viewport.y || y + entry.height > viewport.y + viewport.height) continue;
      ui.button(`reader-section-${entry.id}`, '', 32, y, width - 64, () => actions.jump(entry.offset), { height: entry.height });
      entry.lines.forEach((line, i) => ui.text(line, 44, y + 20 + i * 26, 16, '#eaf2ff', 'left', entry.level === 2 ? 'bold' : 'normal'));
    }
  } else {
    for (const row of layout.rows) {
      const y = viewport.y + row.y - scroll;
      if (y + row.height < viewport.y || y > viewport.y + viewport.height) continue;
      if (row.type === 'text') {
        ui.text(row.text, row.x, y + layout.lineHeight / 2, row.font, row.color, 'left', row.weight);
        continue;
      }
      const loaded = ui.guideImages?.get(row.image.path);
      if (loaded?.status === 'ready') {
        const scale = Math.min(row.width / loaded.image.width, row.height / loaded.image.height);
        const iw = loaded.image.width * scale, ih = loaded.image.height * scale;
        ui.ctx.drawImage(loaded.image, row.x + (row.width - iw) / 2, y + (row.height - ih) / 2, iw, ih);
      } else {
        const message = loaded?.status === 'loading' ? (ui.language === 'en' ? 'Loading diagram…' : '图示加载中…')
          : (ui.language === 'en' ? 'Diagram unavailable. The full explanation is above.' : '图示暂不可用，上方保留完整说明。');
        readingLines(ui.ctx, message, row.width, 15).forEach((line, i) => ui.text(line, row.x, y + 24 + i * 25, 15, '#a6b6cc'));
      }
    }
  }
  ui.ctx.restore();
  if (maxScroll) {
    const track = viewport.height - 8, thumb = Math.max(24, track * viewport.height / contentHeight);
    ui.rect(width - 26, viewport.y + 4 + (track - thumb) * scroll / maxScroll, 3, thumb, 1, '#4d6788');
  }
  if (!credits && !contents) {
    const half = (width - 60) / 2;
    ui.button('reader-prev', ui.language === 'en' ? 'Previous section' : '上一节', 24, footer, half,
      () => actions.scroll(anchors[Math.max(0, index - 1)]?.offset || 0), { height: 44, disabled: index === 0 && scroll === 0 });
    ui.button('reader-next', ui.language === 'en' ? 'Next section' : '下一节', 36 + half, footer, half,
      () => actions.scroll(anchors[index + 1]?.offset ?? maxScroll), { height: 44, disabled: scroll >= maxScroll });
    if (state.kind === 'privacy' && state.onlineEnabled) {
      ui.button('delete-account', ui.label('deleteAccount'), 24, footer + 51, width - 48, actions.deleteAccount,
        { height: 44, disabled: state.deleting });
    } else if (Number.isInteger(current?.lesson) && state.canPractice) {
      ui.button('reader-practice', `${ui.label('practiceLesson')} ${current.lesson + 1}`, 24, footer + 51, half,
        () => actions.practice(current.lesson), { height: 44, primary: true });
      ui.button('reader-contents', ui.language === 'en' ? 'Contents' : '目录', 36 + half, footer + 51, half,
        () => actions.contents(true), { height: 44 });
    } else ui.button('reader-contents', ui.language === 'en' ? 'Contents' : '目录', 24, footer + 51, width - 48,
      () => actions.contents(true), { height: 44 });
  }
  const backY = credits ? footer : footer + 102;
  ui.button('reader-back', contents ? (ui.language === 'en' ? 'Back to article' : '返回正文') : ui.label(state.returnLabel || 'backToGuide'),
    24, backY, width - 48, contents ? () => actions.contents(false) : actions.back, { height: 48 });
  return { viewport, maxScroll, scroll };
}
