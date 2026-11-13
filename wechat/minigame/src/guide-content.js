import { implementationSections, withGuideContents } from '../../../web/web前端/GuideImplementation.js';
import essentialZh from '../../../web/web前端/guide/rule/essential rule.md';
import warZh from '../../../web/web前端/guide/rule/war rule.md';
import { getGuideMarkdown, parseGuideMarkdown } from '../../../web/web前端/GuideContent.js';
import { GUIDE_ASSETS } from './guide-assets.js';

export function multiplayerGuideSections(language) {
  return language === 'en' ? [
    { id: 'multiplayer-board', title: 'Players, shape and starting points', paragraphs: [
      'Choose 2–15 players and a triangular, diamond or hexagonal board in the Board cabin. A diamond joins two equilateral triangles base-to-base. The default shape is a triangle for two or three players and a hexagon for four to fifteen. Games with 7–15 players, and diamond games with three or more players, require random or custom starting nodes. Side length means grid points along each outer side, from 5 to 15.',
      'Starting points can be Default, Random or Custom when that layout exists. A two-player diamond defaults to its two 60-degree acute vertices; a diamond with three or more players has no default layout. Random points are drawn once when a new game starts and kept in saves and replays. Custom board opens one graphical editor for outlines, multiple boundaries, seam pairs and starting nodes. Select a side to edit its roots. Topology presets expand inside the Board cabin; Random map and Custom board are available there too. Selections are saved and take effect through Reset.',
      'With default hexagonal starting points, number corners clockwise from the upper left, 1–6. Four players occupy 1, 2, 4 and 5 in Blue, Red, Purple, Green order. Five occupy 1–5; Orange is fifth. Six occupy all corners; Cyan is sixth.',
      "In a two-player triangular game, the first player's starting node has no protected zone; the second player's start keeps all of its protected neighbors, so the first player still cannot enter them. Diamond, hexagonal and games with three or more players retain symmetric protection for every side. Random and custom starts use their actual neighbors. Direct cuts do not bypass protection.",
    ] },
    { id: 'multiplayer-ai', title: 'Local players, AI and shared rules', paragraphs: [
      'Each side can be human or an AI compatible with the current player count, shape and side length. Three-player trained AI is limited to triangular three-player games, and Hex trained AI to hexagonal 4–6-player games. A two-player diamond offers generic Minimax at depths 2, 3 and 4. Hard retains the deepest fully completed search iteration. The interactive Worker normally uses an explicit budget of about 3 seconds; direct large-board calls without an explicit budget may use the established 11-second limit. On multiplayer diamonds, Easy is the untrained, shape-aware Greedy rule baseline and Hard is generic Multiplayer Minimax search. The native-shape-only Medium tier is unavailable, and the triangle/hexagon multiplayer-easy-v1 weights are never loaded for a diamond.',
      'One, several or every seat may be AI. The list shows only compatible choices. If changing the board makes a selected AI incompatible, choose again before restarting; it is not silently replaced. Hints and replay analysis use a compatible strategy; policy scores are not probabilities.',
      'Each of the 2–15 player setups keeps its own seats. Turn order defaults to the displayed player order; tap a colored tile, then drag it to set the full cycle. Colors and roots keep their owners. Editing settings preserves the running position; reset to apply them. Undo, clock and hints each have a switch and an inline number field. Hints share a saved budget among humans. Replays can keep all players when branching.',
      'Resigned players leave the turn order. Play continues while at least two remain; a sole remaining player wins immediately. All remaining players passing consecutively settles territory. Shared online rooms also accept these player settings. Anonymous contribution is off by default. After explicit opt-in, newly started complete local games support 2–15 players on triangle, hexagon and diamond boards, including multiple-root play, and 2–6 players on topology boards. Online, tutorial, replay and restored games remain excluded; received records await review and never automatically train or replace an AI.',
      'The original Web stories and illustrations below use triangular examples. Their local connection and cut mechanics also apply to diamond and hexagonal boards; use the shape and opening rules described above.',
    ] },
  ] : [
    { id: 'multiplayer-board', title: '人数、棋盘与初始点', paragraphs: [
      '在棋盘舱选择 2–15 人，每种人数都可选三角形、菱形或六边形棋盘。菱形由两个正三角形底对底拼接而成。默认双人、三人为三角形，四至十五人为六边形；7–15 人，以及三人及以上菱形局，仅支持随机或自定义起点。边长指每条外边上的格点数，可选 5–15。',
      '存在预设布局时，起点可选默认、随机或自定义。双人菱形默认占据两枚 60 度锐角顶点；三人及以上菱形没有默认起点。随机起点在重开时生成一次，实际位置随存档和复盘保留。“自定义棋盘”统一打开图形编辑器，可编辑轮廓、多条边界、粘边和各方起点。拓扑预设在棋盘舱内展开，同面板可选随机地图和自定义棋盘。选图会保存，点击重置后生效。',
      '使用六边形默认起点时，从左上角顺时针编号 1–6。四人按蓝、红、紫、绿占据 1、2、4、5 号角；五人占据 1–5 号角，第五方为橙方；六人占满六角，第六方为青方。',
      '双人三角棋盘中，先手起点不设禁区；后手起点保留全部保护邻点，先手仍不能进入。菱形、六边形或三人及以上棋盘继续对每一方起点对称保护。随机与自定义起点按实际邻点判断；直接切线也不能越过保护。',
    ] },
    { id: 'multiplayer-ai', title: '同机玩家、AI 与共同规则', paragraphs: [
      '各席可分别选择真人，或与当前人数、形状、边长兼容的 AI。三人训练 AI 仅用于三角形三人局，六边形训练 AI 仅用于六边形 4–6 人局。双人菱形提供通用 Minimax 深度 2、3、4；困难档保留已完整完成的最深搜索层；交互 Worker 通常使用约 3 秒的显式预算，未指定预算的大棋盘直接调用仍可使用原有 11 秒上限。多人菱形的“简单”是不加载训练权重、按棋盘规则运行的通用贪心，“困难”是通用 Multiplayer Minimax 搜索。不开放仅限原生形状的中等档，也绝不会为菱形加载三角形/六边形的 multiplayer-easy-v1 权重。',
      '一席、多席或全部 AI 都可开局，列表只显示兼容选项。更改棋盘后，若已选 AI 不兼容，需重选后再开局，不会自动换成另一种。提示与复盘分析使用兼容策略；策略评分不是概率。',
      '2–15 人各自保留席位设置。行动顺序默认按显示的玩家序号排列；点选颜色块后拖动，可设置完整轮转顺序，颜色和起点归属不交换。修改设置会保留当前棋局，重置后才生效。悔棋、计时、提示各占一行，左侧开关，右侧直接输入数值。所有真人共用本局提示次数，续局保留；复盘分支可沿用全部玩家配置。',
      '认输后退出轮转，至少还有两方就继续；只剩一方时立即获胜。所有未认输玩家连续各跳过一次后，按领土结算。好友联机也支持这些人数与起点设置。匿名棋谱贡献默认关闭；主动同意后，支持随后新开始并完整结束的 2–15 人三角形、六边形、菱形及多起点本地对局，以及 2–6 人拓扑对局。联机、教学、复盘和恢复局仍不参与；收到的棋谱仅待审核，不会自动训练或替换 AI。',
      '下方网页版故事与原图沿用三角棋盘示例。连接和切断等局部机制同样适用于菱形和六边形，棋盘形状与起步保护以上文为准。',
    ] },
  ];
}

const IMAGE_TEXT = {
  zh: {
    playable: ['可落子区域', '图中绿色标记展示示例局面的可落点。实际对局以当前棋盘上的合法落点为准。', 0],
    cut1: ['切断之前', '观察连回初始点的路径。攻击敌方连线，可能让整段结构失去连接。', 2],
    cut2: ['切断之后', '失去所有起点路径的节点与连线被清除；仍有其他连接的部分会保留。', 2],
    start: ['起步保护', '双人三角局仅后手起点保留图示保护点，先手起点不设禁区。双人菱形默认起点位于两枚 60 度锐角；菱形、六边形或三人及以上棋盘按各方实际起点对称保护，三人及以上菱形仅用随机或自定义起点。'],
    triangle: ['三点限制', '不能主动形成三个己方节点构成的相邻链或簇，不仅限于最小三角形；只有本次落子实际切断敌方连线时才豁免。', 3],
  },
  en: {
    playable: ['Playable points', 'Green markers show legal points in this example. Use the legal markers on your current board when playing.', 0],
    cut1: ['Before a cut', 'Look for paths back to the starting node. Cutting an enemy link may disconnect a whole structure.', 2],
    cut2: ['After a cut', 'Nodes and links with no remaining path to their start are removed. An alternative route keeps a structure alive.', 2],
    start: ['Protected opening', "In a two-player triangle, only the second player's start keeps the illustrated protected neighbors; the first player's start has no protected zone. A two-player diamond defaults to the two 60-degree acute vertices. Diamond, hexagonal and games with three or more players protect every side's actual start symmetrically; diamonds with three or more players use random or custom starts only."],
    triangle: ['Three-point limit', 'Do not actively form a connected adjacent chain or cluster of three friendly nodes, including but not limited to the smallest triangle. Only a move that actually cuts an enemy link is exempt.', 3],
  },
};
const imageSection = (id, lang) => {
  const [title, caption, lesson] = IMAGE_TEXT[lang][id];
  return { id: `diagram-${id}`, title, paragraphs: [caption], lesson,
    image: { ...GUIDE_ASSETS.find(asset => asset.id === id), alt: title } };
};
const clean = value => String(value).replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
const blockText = block => clean(block.label ? `${block.label}：${block.text}` : block.text || '')
  .replace('双方轮流在三角网格落子', '玩家轮流在三角、菱形或六边形棋盘的格点落子')
  .replace('靠近初始点的两个相邻位置', '双人三角局仅后手起点旁的有效相邻位置（先手起点不设禁区；双人菱形默认位于两枚 60 度锐角；菱形、六边形或三人及以上棋盘仍保护各方实际起点）')
  .replace('Players take turns placing nodes on a triangular grid.', 'Players take turns placing nodes on a triangular, diamond or hexagonal board.')
  .replace("the two positions adjacent to a player's starting node", "the valid neighbors of the second player's start in a two-player triangle (the first player's start has no protected zone; a two-player diamond defaults to the two 60-degree acute vertices; diamond, hexagonal and games with three or more players still protect every side's actual start)");

function essentialSections(lang) {
  const blocks = parseGuideMarkdown(lang === 'zh' ? essentialZh : getGuideMarkdown('rulesEssential', 'en'));
  const sections = [];
  let current;
  for (const block of blocks) {
    if (block.type === 'image') continue; // Original figures are separate, comfortably sized pages below.
    if (block.type === 'callout') {
      current = { id: `essential-${sections.length}`, title: block.text.replace(/[【】]/g, ''), paragraphs: [] };
      sections.push(current);
    } else if (block.text) (current ||= sections[0] = { id: 'essential-0', title: lang === 'zh' ? '简明规则' : 'Essentials', paragraphs: [] })
      .paragraphs.push(blockText(block));
  }
  sections[0].lesson = 1;
  sections[1].lesson = 2;
  // Keep Web prose, followed by the current ending contract absent from the short Web edition.
  sections.push({
    id: 'essential-finish', title: lang === 'zh' ? '跳过、认输与结算' : 'Pass, resign and settle', lesson: 4,
    paragraphs: lang === 'zh' ? [
      '你可以主动跳过；没有合法落点时自动跳过。所有仍在场的玩家连续各跳过一次后结算，期间有人落子则重新计数。',
      '正常结算比较未认输玩家的离散领土点数，最高分相同则平局。认输后退出轮转；其余玩家继续，若只剩一人则立即由其获胜。',
    ] : [
      'You may pass voluntarily. Having no legal placement causes an automatic pass. The game settles after all remaining players pass consecutively once each. Any placement resets that count.',
      'Normal settlement compares discrete territory points among players who have not resigned. Equal highest scores draw. Resigning leaves the turn order; the other players continue. A sole remaining player wins immediately.',
    ],
  });
  return [...sections, ...['playable', 'cut1', 'cut2', 'start', 'triangle'].map(id => imageSection(id, lang))];
}

function warSections(lang) {
  const blocks = parseGuideMarkdown(lang === 'zh' ? warZh : getGuideMarkdown('rulesWar', 'en'));
  if (blocks.some(block => block.type === 'callout')) {
    const sections = [];
    let current = { id: 'war-0', title: lang === 'zh' ? '指挥官，欢迎' : 'Welcome, Commander', paragraphs: [] };
    for (const block of blocks) {
      if (block.type === 'callout') {
        if (current.paragraphs.length) sections.push(current);
        current = { id: `war-${sections.length}`, title: block.text.replace(/[【】]/g, ''), paragraphs: [] };
      } else if (block.type !== 'image' && block.text) current.paragraphs.push(blockText(block));
    }
    if (current.paragraphs.length) sections.push(current);
    return [...sections, ...['start', 'playable', 'triangle', 'cut1', 'cut2'].map(id => imageSection(id, lang))];
  }
  const paragraphs = blocks.filter(block => block.type !== 'image' && block.text).map(blockText);
  // The Web story used geometric "area", a tightened outline and no-move ending.
  // Replace those passages with the current territory-v3 contract.
  const accurateTerritory = lang === 'zh'
    ? '你的目标是扩大安全领土：己方节点与补给线经过的格点始终计分，不要求闭合。己方点线隔开的空腔逐个判断；没有敌方元素的空腔计分，包括甜甜圈形状的内孔。同一点只算一次。'
    : 'Your nodes and supply-line points always score, even without a loop. Each pocket cut off from the exterior by your points counts when it contains no enemy, including a donut-shaped inner hole. Each point counts once.';
  const accurateEnding = lang === 'zh'
    ? '想暂时按兵不动时，你可以主动跳过。所有仍在场的玩家连续各跳过一次，战役就结束并比较领土点数；认输的玩家退出轮转，只剩一人时立即获胜。去吧，指挥官，愿你的防线坚不可摧。'
    : 'You may hold position by passing. Once all remaining players pass consecutively once each, the battle ends and territory points decide the result. Resigned players leave the turn order; a sole remaining player wins immediately. Go on, Commander. May your lines hold.';
  const adjusted = paragraphs.map(paragraph =>
    /你的终极目标|Your ultimate objective/.test(paragraph) ? accurateTerritory
      : /当所有的硝烟|When the smoke clears/.test(paragraph) ? accurateEnding : paragraph);
  const titles = lang === 'zh'
    ? ['指挥官，欢迎', '补给就是生命线', '扩张与防守', '大本营的保护', '派兵与连线', '守住安全领土', '阵型与切断', '胜利与终局']
    : ['Welcome, Commander', 'Supply is your lifeline', 'Expansion and defense', 'Protecting headquarters', 'Deploy and connect', 'Secure territory', 'Formation limits', 'Cutting supply', 'Victory and settlement'];
  return [...adjusted.map((paragraph, i) => ({
    id: `war-${i}`, title: titles[i] || (lang === 'zh' ? '战场故事' : 'Battlefield story'), paragraphs: [paragraph],
  })), ...['start', 'playable', 'triangle', 'cut1', 'cut2'].map(id => imageSection(id, lang))];
}

export function guideDocument(kind, language) {
  const lang = language === 'en' ? 'en' : 'zh';
  if (kind === 'rules-math' || kind === 'why-code') {
    const sections = implementationSections(kind === 'rules-math' ? 'rulesMath' : 'whyCode', lang);
    if (kind === 'rules-math') {
      const afterConnectivity = sections.findIndex(section => section.id === 'rulesMath-algorithms-connectivity') + 1;
      sections.splice(afterConnectivity, 0, ...['start', 'cut1', 'cut2'].map(id => ({ ...imageSection(id, lang), level: 3 })));
    }
    return withGuideContents(sections, lang);
  }
  if (kind === 'why-talk') {
    const blocks = parseGuideMarkdown(getGuideMarkdown(kind === 'why-talk' ? 'whyTalk' : 'whyCode', lang));
    const sections = []; let section = { id: `${kind}-0`, title: lang === 'zh' ? '游戏的趣味' : 'Why 生命线策略棋?', paragraphs: [] };
    for (const block of blocks) {
      if (block.type.startsWith('heading')) { if (section.paragraphs.length) sections.push(section); section = { id: `${kind}-${sections.length}`, title: clean(block.text), paragraphs: [] }; }
      else if (block.type === 'codeblock') section.paragraphs.push(block.code);
      else if (block.type === 'table') section.paragraphs.push(block.headers.map(cell => clean(cell.text)).join(' · '),
        ...block.rows.map(row => row.map(cell => clean(cell.text)).join(' · ')));
      else if (block.text) section.paragraphs.push(blockText(block));
    }
    if (section.paragraphs.length) sections.push(section);
    if (kind === 'why-talk') sections.unshift({ id: 'why-current-rules', title: lang === 'zh' ? '阅读提示' : 'Current rules', paragraphs: [lang === 'zh' ? '下文沿用网页版的策略直觉。当前规则允许主动跳过；关于迫移的比喻不表示必须落子。' : 'This Web essay describes strategic intuition. Current rules allow passing; the zugzwang analogy does not require placing a stone.'] });
    if (kind === 'why-talk') sections.push({ id: 'why-three-balance', title: lang === 'zh' ? '三人制衡' : 'Three-player balance',
      paragraphs: [lang === 'zh' ? '网页版的三人局示例：一次行动可能同时改变另两方的机会。' : 'A Web three-player example: one move can change the opportunities of both other players.'],
      image: { ...GUIDE_ASSETS.find(asset => asset.id === 'three-balance') } });
    return sections;
  }
  if (kind === 'rules-essential') return [...essentialSections(lang), ...multiplayerGuideSections(lang)];
  if (kind === 'rules-war') return [...multiplayerGuideSections(lang), ...warSections(lang)];

  return null;
}
