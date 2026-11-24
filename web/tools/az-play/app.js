// AZ play lab UI: native engine in the page for legality/display, search in a module worker.
import { newProductEngine, geometry, readStates, v3Area } from '../az/az-features.mjs';
import { applyIndex } from '../az/az-mcts.mjs';

const $ = id => document.getElementById(id);
const canvas = $('board'), ctx = canvas.getContext('2d');
const COLORS = { BLACK: '#6c9fff', WHITE: '#ff8078', accent: '#4aa8ff', grid: 'rgba(166,182,204,.18)', empty: 'rgba(166,182,204,.55)' };
const NAMES = { BLACK: '蓝方', WHITE: '红方' };
let manifest = [], history = [], human = 'BLACK', engine = newProductEngine(), thinking = false, requestId = 0, lastAi = null;
const worker = new Worker(new URL('./ai-worker.js', import.meta.url), { type: 'module' });
const g = geometry(engine);

function rebuild() { engine = newProductEngine(); for (const i of history) applyIndex(engine, i); }
function layout() {
  const pad = 46, W = canvas.width, H = canvas.height, s = Math.min((W - 2 * pad) / 10, (H - 2 * pad) / (10 * Math.sqrt(3) / 2));
  const ox = (W - 10 * s) / 2, oy = H - pad - (H - 2 * pad - 10 * s * Math.sqrt(3) / 2) / 2;
  return { s, pos: i => { const [x, y] = g.xy[i]; return [ox + (x + y / 2) * s, oy - y * s * Math.sqrt(3) / 2]; } };
}
function draw() {
  const { s, pos } = layout();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = 1; ctx.strokeStyle = COLORS.grid;
  for (let k = 0; k < g.geoPairs.length; k += 2) {
    const [a, b] = [pos(g.geoPairs[k]), pos(g.geoPairs[k + 1])];
    ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
  }
  const states = readStates(engine, g);
  const ps = p => engine._getPlayerStates(p);
  for (const p of engine.activePlayers) {
    const other = engine.activePlayers.find(q => q !== p), area = v3Area(g, states, ps(p), ps(other));
    ctx.fillStyle = p === 'BLACK' ? 'rgba(108,159,255,.13)' : 'rgba(255,128,120,.13)';
    for (let i = 0; i < g.n; i++) if (area.inArea[i] && states[i] === 0) { const [x, y] = pos(i); ctx.beginPath(); ctx.arc(x, y, s * 0.42, 0, 7); ctx.fill(); }
    ctx.strokeStyle = COLORS[p]; ctx.lineWidth = Math.max(3, s * 0.12); ctx.lineCap = 'round';
    for (const key of engine._getEdges(p)) {
      const [a, b] = key.split('|').map(k => g.keyToIdx.get(k));
      ctx.beginPath(); ctx.moveTo(...pos(a)); ctx.lineTo(...pos(b)); ctx.stroke();
    }
  }
  for (let i = 0; i < g.n; i++) {
    const [x, y] = pos(i), st = states[i];
    const owner = st === ps('BLACK').node || st === ps('BLACK').line ? 'BLACK' : st === ps('WHITE').node || st === ps('WHITE').line ? 'WHITE' : null;
    const isNode = owner && st === ps(owner).node;
    ctx.beginPath(); ctx.arc(x, y, isNode ? s * 0.26 : owner ? s * 0.11 : s * 0.07, 0, 7);
    ctx.fillStyle = owner ? COLORS[owner] : COLORS.empty; ctx.fill();
    if (engine.getRoots('BLACK').some(r => g.keyToIdx.get(`${r[0]},${r[1]}`) === i) || engine.getRoots('WHITE').some(r => g.keyToIdx.get(`${r[0]},${r[1]}`) === i)) {
      ctx.strokeStyle = '#eaf2ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, s * 0.36, 0, 7); ctx.stroke();
    }
  }
  const last = history.at(-1);
  if (last !== undefined && last < g.n) { const [x, y] = pos(last); ctx.strokeStyle = COLORS.accent; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, s * 0.42, 0, 7); ctx.stroke(); }
  const areas = Object.fromEntries(engine.activePlayers.map(p => [p, v3Area(g, states, ps(p), ps(engine.activePlayers.find(q => q !== p))).area]));
  $('sb').textContent = areas.BLACK; $('sw').textContent = areas.WHITE;
  $('lb').textContent = human === 'BLACK' ? '你' : 'AI'; $('lw').textContent = human === 'WHITE' ? '你' : 'AI';
  let status;
  if (engine.gameOver) {
    const w = engine.getWinner();
    status = w === 'DRAW' ? `终局：平局 ${areas.BLACK}:${areas.WHITE}` : `终局：${NAMES[w]}${w === human ? '（你）' : '（AI）'}获胜 ${areas.BLACK}:${areas.WHITE}`;
  } else status = thinking ? `AI（${NAMES[engine.currentPlayer]}）思考中…` : engine.currentPlayer === human ? `轮到你（${NAMES[human]}）` : `轮到 AI（${NAMES[engine.currentPlayer]}）`;
  if (lastAi && !thinking) status += ` · 上一步 AI 用时 ${(lastAi.ms / 1000).toFixed(1)} 秒、${lastAi.sims} 次模拟、自评 ${(lastAi.value * 100).toFixed(0)}`;
  $('status').textContent = status;
  $('pass').disabled = thinking || engine.gameOver || engine.currentPlayer !== human;
  $('undo').disabled = thinking || !history.length;
}
function log(text) { $('log').textContent = `${text}\n${$('log').textContent}`.slice(0, 4000); }
function model() { return manifest.find(m => m.id === $('model').value) ?? manifest[0]; }
function maybeAi() {
  draw();
  if (engine.gameOver || engine.currentPlayer === human || thinking) return;
  thinking = true; draw();
  const [sims, timeMs] = $('strength').value.split('|').map(Number);
  const id = ++requestId;
  worker.postMessage({ id, history: [...history], sims, timeMs, seed: 1000 + history.length, model: model() });
}
worker.onmessage = ({ data }) => {
  if (data.id !== requestId) return; // stale (new game / undo)
  thinking = false;
  if (data.error) { log(`AI 错误：${data.error}`); draw(); return; }
  try { applyIndex(engine, data.index); history.push(data.index); lastAi = data; }
  catch (e) { log(`AI 动作被规则拒绝：${e.message}`); }
  log(`AI ${data.index === g.n ? 'PASS' : g.xy[data.index].join(',')} · ${(data.ms / 1000).toFixed(1)}s · ${data.sims} 模拟`);
  maybeAi();
};
canvas.addEventListener('click', ev => {
  if (thinking || engine.gameOver || engine.currentPlayer !== human) return;
  const r = canvas.getBoundingClientRect(), x = (ev.clientX - r.left) * canvas.width / r.width, y = (ev.clientY - r.top) * canvas.height / r.height;
  const { s, pos } = layout();
  let best = -1, bd = Infinity;
  for (let i = 0; i < g.n; i++) { const [px, py] = pos(i), d = (px - x) ** 2 + (py - y) ** 2; if (d < bd) { bd = d; best = i; } }
  if (bd > (s * 0.5) ** 2) return;
  const result = engine.playMove(g.xy[best]);
  if (!result?.success) { log(`该点不能落子（${result?.reason ?? '规则'}）`); return; }
  history.push(best); maybeAi();
});
$('pass').onclick = () => { if (engine.skipTurn()?.success) { history.push(g.n); maybeAi(); } };
$('undo').onclick = () => {
  requestId++; thinking = false;
  // Undo the human's last move and every AI reply after it.
  rebuild();
  while (history.length) {
    history.pop(); rebuild();
    if (engine.currentPlayer === human && !engine.gameOver) break;
  }
  lastAi = null; maybeAi();
};
const start = color => { requestId++; thinking = false; human = color; history = []; lastAi = null; rebuild(); $('log').textContent = ''; maybeAi(); };
$('newBlue').onclick = () => start('BLACK');
$('newRed').onclick = () => start('WHITE');
$('export').onclick = () => {
  const m = model();
  const blob = new Blob([JSON.stringify({ schema: 'lifeline-az-play-record-v1', rules: 'g11 triangle territory-v3 classic duel-first-unprotected-v1',
    human, model: { id: m.id, label: m.label, sha256: m.sha256 ?? null, netWeight: m.netWeight ?? null }, actions: history,
    pass_index: g.n, finished: engine.gameOver, winner: engine.gameOver ? engine.getWinner() : null, exported: new Date().toISOString() }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `lifeline-az-${Date.now()}.json`; a.click();
};
manifest = await (await fetch('/models/manifest.json', { cache: 'no-store' })).json();
for (const m of manifest) { const o = document.createElement('option'); o.value = m.id; o.textContent = m.label; $('model').append(o); }
draw();
