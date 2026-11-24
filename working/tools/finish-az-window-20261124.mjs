// Post-window processing (runs after the supervisor exits; no further training):
// cut statistics, counterexample exposure, compact report, Chinese summary, and
// publication of the frozen final model to the local play lab manifest.
// Usage: node finish-az-window-20261124.mjs --run ROOT --out DOCDIR --models PLAYMODELS --cutset POSITIONS.json
import { readFile, writeFile, mkdir, copyFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const az = p => resolve(repo, 'web/tools/az', p);
const arg = n => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
const run = resolve(arg('--run')), out = resolve(arg('--out')), models = resolve(arg('--models')), cutset = resolve(arg('--cutset'));
await mkdir(out, { recursive: true });
const errors = [];
const rj = async p => existsSync(p) ? JSON.parse(await readFile(p, 'utf8')) : null;
function node(args, label) {
  const r = spawnSync(process.execPath, args, { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) { errors.push(`${label}: exit ${r.status} ${String(r.stderr).slice(-400)}`); return null; }
  return r.stdout;
}
const state = await rj(resolve(run, 'state.json'));
const cand = state?.finalCandidate ?? state?.best ?? null;

// 1. Cut statistics over final-evaluation games.
const finalDirs = existsSync(resolve(run, 'final')) ? (await readdir(resolve(run, 'final'), { withFileTypes: true }))
  .filter(d => d.isDirectory()).map(d => resolve(run, 'final', d.name)) : [];
let cutStats = null;
if (finalDirs.length) {
  const text = node([az('az-cut-stats.mjs'), ...finalDirs, '--min-loss', '3'], 'cut-stats');
  if (text) { cutStats = JSON.parse(text); await writeFile(resolve(out, 'cut-stats.json'), JSON.stringify(cutStats, null, 1)); }
}
// 2. Counterexample exposure (G2 positions): final model and the gen-0 heuristic teacher.
const exposure = {};
for (const [label, extra] of [['final', cand?.weights ? ['--net', cand.weights, '--net-weight', String(cand.netWeight ?? 1)] : null], ['heuristic', []]]) {
  if (!extra || !existsSync(cutset)) continue;
  const text = node([az('az-cut-positions.mjs'), 'eval', '--positions', cutset, '--sims', '800', ...extra], `cut-exposure-${label}`);
  if (text) exposure[label] = JSON.parse(text);
}
await writeFile(resolve(out, 'cut-exposure.json'), JSON.stringify(exposure, null, 1));
// 3. Compact report.
node([az('az-report.mjs'), '--run', run, '--out', out, '--cut-stats', resolve(out, 'cut-stats.json'), '--cut-eval', resolve(out, 'cut-exposure.json')], 'report');
const report = await rj(resolve(out, 'RESULT.json'));
// 4. Publish the frozen final model to the play lab.
let published = null;
try {
  if (cand?.weights && existsSync(cand.weights)) {
    await mkdir(models, { recursive: true });
    const file = `az-${cand.label}-${cand.sha256.slice(0, 8)}.json`;
    await copyFile(cand.weights, resolve(models, file));
    const manifestPath = resolve(models, 'manifest.json');
    const manifest = (await rj(manifestPath)) ?? [];
    const entry = { id: `az-${cand.label}-${cand.sha256.slice(0, 8)}`, label: `AZ 最终模型（${cand.label}，${cand.sha256.slice(0, 8)}）`,
      url: `/models/${file}`, sha256: cand.sha256, netWeight: cand.netWeight ?? 1 };
    await writeFile(manifestPath, JSON.stringify([entry, ...manifest.filter(m => m.id !== entry.id)], null, 1));
    published = entry;
  }
} catch (e) { errors.push(`publish: ${e.message}`); }
// 5. Chinese summary.
const pct = x => x == null ? '—' : `${(100 * x).toFixed(1)}%`;
const lines = ['# AZ-v1 计算窗口结果（自动生成）', ''];
const w = report?.window;
if (w) lines.push(`窗口：${new Date(w.start_epoch_ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })} 至 ${new Date(w.deadline_epoch_ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}（北京时间）`, '');
lines.push('## 各代训练', '', '| 代 | 自然终局局数 | 留出价值 MSE | 常数基线 | 胜负符号准确率 | 门控得分 | 晋升 |', '| --- | ---: | ---: | ---: | ---: | --- | --- |');
for (const g of report?.generations ?? []) {
  const gate = (g.gate ?? []).map(x => `w${x.netWeight}: ${x.A}-${x.B}-${x.D}（${pct(x.score)}）`).join('；');
  lines.push(`| ${g.gen} | ${g.games ?? '—'} | ${g.val?.value?.toFixed(3) ?? '—'} | ${g.val?.value_const_baseline?.toFixed(3) ?? '—'} | ${pct(g.val?.sign_acc)} | ${gate} | ${g.promoted ? '是' : '否'} |`);
}
lines.push('', `最终冻结模型：${cand?.label ?? '—'}（sha256 ${cand?.sha256 ?? '无网络'}，netWeight ${cand?.netWeight ?? '—'}）`, '');
lines.push(`## 终评（AZ ${report?.final?.sims ?? '—'} 模拟 / ≤${(report?.final?.timeMs ?? 0) / 1000} 秒每步，新随机两手开局，换座）`, '',
  '| 对手 | 计划 | 自然终局 | AZ 胜-负-平 | AZ 得分率 | 95% 区间 | AZ 执蓝 | AZ 执红 | 错误/截断 | AZ 每步平均/P95/最长 |', '| --- | ---: | ---: | --- | ---: | --- | --- | --- | --- | --- |');
for (const [k, v] of Object.entries(report?.final?.opponents ?? {})) {
  const t = v.azMoveTiming;
  lines.push(`| ${k} | ${v.planned} | ${v.natural} | ${v.azWins}-${v.oppWins}-${v.draws} | ${pct(v.azScore)} | ${v.wilson95 ? `${pct(v.wilson95[0])}–${pct(v.wilson95[1])}` : '—'} | ${v.azAsBlue ? `${v.azAsBlue.w}/${v.azAsBlue.n}` : '—'} | ${v.azAsRed ? `${v.azAsRed.w}/${v.azAsRed.n}` : '—'} | ${v.errors ?? 0}/${v.truncated ?? 0} | ${t ? `${(t.meanMs / 1000).toFixed(1)}/${(t.p95Ms / 1000).toFixed(1)}/${(t.maxMs / 1000).toFixed(1)} 秒` : '—'} |`);
}
if (cutStats) {
  lines.push('', '## 被切统计（一手被切掉 ≥3 个节点；终评对局逐手原生重放）', '', '| 选手 | 局数 | 每局被切次数 | 每局因切断失去节点 | 每局连续被切 | 单次最大损失 | 第20手连根节点均值 |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const [k, v] of Object.entries(cutStats.players)) lines.push(`| ${k} | ${v.games} | ${v.cutEventsPerGame} | ${v.nodesLostToCutsPerGame} | ${v.consecutiveCutsPerGame} | ${v.maxSingleLoss} | ${v.meanRootedNodesAtPly20 ?? '—'} |`);
}
lines.push('', '## G2 被切反例集（21 个局面：G2 走后对方下一手切掉 ≥3 节点）', '');
for (const [k, v] of Object.entries(exposure)) lines.push(`- ${k === 'final' ? '最终模型' : '第0代启发式老师'}：走完后对方仍能一手切掉 ≥3 节点的局面 ${v.exposedAfterMove}/${v.positions}（${pct(v.exposedRate)}）；G2 原走法为 21/21（选样条件）`);
lines.push('', '## 试玩', '', published ? `最终模型已加入本地对战页 http://127.0.0.1:8920/ 的“模型”下拉框：${published.label}` : '没有晋升的网络模型，对战页仍只有启发式老师。',
  '', '## 局限', '', '- 单台笔记本上的 Node 对战，多局并行共享 CPU；不是手机实测，也不是真人盲测；候选未进入正式产品。',
  '- 开局为随机两手，同一开局换座两局相关；胜率区间按局数近似计算。', ...(errors.length ? ['', '## 收尾错误', '', ...errors.map(e => `- ${e}`)] : []));
await writeFile(resolve(out, 'SUMMARY.zh.md'), lines.join('\n') + '\n');
console.log(JSON.stringify({ out, published: published?.id ?? null, errors }));
