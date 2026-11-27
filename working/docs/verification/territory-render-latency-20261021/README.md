# 本地网页领土延迟优化（2026-10-21）

状态：本地实现与浏览器验证通过；未部署、未推送。使用已有 `codex/ai-improvement-recovery-20261021` 工作分支，保留工作区中原有的悔棋、移动端和其他改动。

## 原因和实现

原流程每次刷新都会取消旧 Worker 并新建 Worker；只有全部玩家的领土计算完成后才返回结果。`territoryPending` 时绘图又隐藏所有旧领土。因此重复刷新、快速连续落子和某个玩家较慢的计算会延长整盘无领土的时间。

最终实现使用最多三个常驻 Worker（不超过可用硬件预算及玩家数）。相同请求去重，忙碌期间只排队最新局面，不因普通刷新反复终止计算。每个任务调用原有 `GameEngine._computeTerritory(player)`；当前局面的一个玩家计算完成即可显示该颜色。只有所有玩家均完成时才通过原来的 `applyTerritoryCache` 一次提交完整比分。重开、恢复、销毁会清理 Worker；请求 ID、引擎身份、position revision、规则、行动方、territory revision 和 gameOver 均参与结果检查。

`GameEngine.js`、AI 搜索、领土候选枚举、裁剪判定、计分和赢家逻辑没有修改。引擎 SHA-256：`513e0cbc99ec6d25614a4487b1ac1b5860a50b13af2472b7f5c79bcd2240c639`。不会把旧局面多边形或估算面积冒充当前结果，也没有缩减搜索或最短路候选。

## 实际尝试的方法

| 方法 | 实验结果与选择 |
| --- | --- |
| 常驻单线程，按玩家分批返回，重复请求合并 | 减少冷启动，较早出现第一块领土；六人 15 阶的完整更新时间在本次样本中反而比原流程慢，未统一采用单线程配置。 |
| 最多三个常驻线程，按玩家并行，合并过时队列 | 采用。多人局显著缩短完整等待，同时避免一个慢颜色阻挡其他已完成颜色。双人也保留两路上限；实际线程数受硬件预算约束。 |
| 对变化区域裁剪、清除并增量重绘 | 实现并实测后拒绝启用。256 次比较中 208 次出现像素差异。候选仅保留在 `tests/territory-dirty-experiment.mjs`，产品不导入。 |
| 缓存各颜色的 Path2D，轮廓或布局改变时重建 | 采用。256 次像素比较全相同，但单独的性能收益较小；没有将每个小三角拆成独立透明填充，从而保留原多边形描边与叠色方式。 |

## 同局面浏览器测量

Windows / Chromium 155，16 个逻辑处理器。每种方案预热一次，再取 3 次的中位数；一次性 Worker 每次仍重新创建。单位为毫秒，计时从提交任务到 Canvas 的下一次绘制帧，未包含构造测试局面的时间。以下为方法比较中的并行候选，亦为最终选用的调度方式。

| 棋盘 / 人数 / 已走步数 | 原流程完整显示 | 并行首块显示 | 并行完整显示 | 完整等待减少 |
| --- | ---: | ---: | ---: | ---: |
| 三角 15 / 2 / 20 | 321.3 | 51.0 | 272.3 | 15.3% |
| 三角 15 / 3 / 15 | 102.1 | 16.4 | 46.1 | 54.8% |
| 六角 9 / 4 / 48 | 797.9 | 51.4 | 354.7 | 55.5% |
| 六角 9 / 5 / 60 | 844.5 | 117.2 | 281.8 | 66.6% |
| 六角 9 / 6 / 72 | 621.0 | 60.2 | 239.7 | 61.4% |
| 六角 15 / 6 / 72 | 599.3 | 102.1 | 318.7 | 46.8% |

原始紧凑数据见 `method-comparison.json`。该次完整实验仍记录了暂定的双人单线程选择；随后根据完整比较取消了该特例，最终统一使用并行上限。最终双人控制器复测另存 `final-configuration.json`。不同执行次序、负载和硬件会改变绝对耗时，这不是所有局面的最坏耗时上界。

Canvas 的单次绘制约 3–7 ms，路径缓存前后有小幅波动；大量等待主要来自精确领土计算及其调度，而不是画三角形本身。

## 正确性与连续对局

- 六个浏览器局面，每种方法的每个样本，都与完整原算法逐项比较全部多边形顶点、离散 `area` 与 `displayArea`，全部相同。
- 256 次 Canvas 逐字节比较通过：390×340、960×720，DPR 1/2，颜色逐个出现／移除及整盘完成。比较固定 `willReadFrequently` 后端，避免 Chromium 在连续读回时自动切换 GPU/CPU；这不是所有设备、所有 GPU 后端的像素一致性证明。
- 六人九阶真实 `GameController` 连续第 48–80 步：32 步只创建 3 个线程，79 次绘制中没有过期局面，22 个局面显示了当前精确领土，末步 142 ms 后完成。计算中重开、回退到第 48 步、重放到第 80 步均保持精确结果。见 `continuous-play.json`。
- 缩小画布后重复连续对局检查也通过：84 次绘制、0 次过期覆盖、22 个局面显示领土、末步 211 ms 完成，见 `continuous-play-resize.json`。本地游戏入口加载及该回归页面未观察到控制台 error/warn。
- 新增 Node 调度回归：30 次重复刷新去重、40 个积压 revision 只保留最新、乱序与重复旧响应、各状态字段过期、错误载荷、创建／发送／Worker 异常、超时、重开清理。
- 34 个复用 Worker 的单玩家结果与完整计算一致，覆盖 v1/v2、三角／六角和不同人数／中途状态。
- 测试加载器同步适配当前工作区既有的 LocalUndo 依赖与新的 Worker pool；没有修改悔棋功能实现。

本次以下命令全部退出 0（仓库根目录，Node 22.22.3）：

```powershell
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-pool.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-worker.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-v2.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-hex-render-worker.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-board-input.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-local-game-session.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-replay-codec.mjs'
```

浏览器复现：复用现有本地静态服务，打开 `/tests/territory-render-browser.html`，点击“运行对比与一致性检查”；连续对局打开 `/tests/territory-live-browser.html`。完整比较会构造 72 步大棋盘，构造期间测试页面可能短暂忙碌。`?quick=1` 只验证双人案例，不能替代完整六组测量。

验证边界：本地真实 Canvas / module Worker 与上述固定局面；未运行服务器部署、线上联机或真实手机测试。仍保持精确原算法，因此极端复杂局面的单个玩家计算时间并未被改成固定常数。截图、临时日志在被忽略的 `local_artifacts/territory-render-latency-20261021/`；源码和本目录的紧凑数据可纳入版本控制。
