# 第二轮：底层、网页和小游戏性能优化

本轮由三个子 agent 分工完成，主任务负责 Controller/Worker 去重与跨模块整合。基线是第一轮已完成优化的工作区快照，见 `baseline.json`，不是 Git HEAD。当前改动保留规则、精确领土、完整历史、候选顺序、同值选择规则、颜色叠加和 AI 预算。本轮没有部署服务器、上传小游戏、提交或推送。

## 实现与实测增量

| 方向 | 本轮实现 | 同条件本地结果 |
| --- | --- | --- |
| 底层精确计算 | 最短路径墙体包络、前驱 DAG 子树排除、实时最佳周长界；只跳过可证明无法通过原检查的候选 | 四个固定局面计算全部玩家领土加速 2.49～5.12 倍 |
| 网页渲染与调度 | 有界 Path2D 缓存；保留原绘制顺序和最终 currentPath；完整请求在序列化前去重；由完整画面指纹决定是否重绘 | 六人 15 边棋盘绘制提交 0.5→0.3 ms；101 次相同同步的完整序列化从 101 次减为 1 次 |
| 小游戏 Worker | 独占复用一个包含完整历史的引擎；严格检查设置和全部动作前缀，只回放新增后缀；撤销、分支、错误或不匹配时重新恢复 | 独立 Node 对比中，正常后续落子处理下降 55～62%；首个请求没有稳定改善 |

领土计算九轮交替计时，排除两轮预热，并在每个样本比较完整结果：

| 固定局面 | 本轮前 | 本轮后 |
| --- | ---: | ---: |
| 三角 15，双人 | 247.68 ms | 48.39 ms |
| 三角 15，三人 | 37.61 ms | 15.08 ms |
| 六角 9，六人 | 407.20 ms | 93.75 ms |
| 六角 15，六人 | 585.03 ms | 149.34 ms |

这些值是 Node 顺序计算全部玩家领土的耗时，不是屏幕显示延迟。网页绘制单项也不是所有场景都改善：三人 15 边的强制读回测量 1.9→2.0 ms，六人 15 边的重复刷新 0.05→0.06 ms；完整数据保留在 `web/README.md`。

小游戏独立 Worker 缓存基准固定在旧核心 `36a29…`，分别测得正常 APPLY 为 134.48→59.82、59.49→24.26、307.00→117.83、600.21→233.04 ms。新核心随后完成整合，不能把这组独立测量误称为新核心组合后的最终性能。

## 结果一致性与整合

- Web 和小游戏分别对各自本轮前的核心进行了完整差分：各 316 个局面、1,250 份有序领土结果一致；包含合法性、完整状态、历史、攻击、清除、终局、异常恢复及缓存隔离。
- 新增边界检查通过 168 份重复/回折轮廓结果和 243 组有序路径对照。v1/v2、六角几何、87 个多人重连场景和 AI 搜索保态回归通过。
- 网页渲染有 820 次精确路径/状态/顺序/最终 currentPath 对照，以及 536 次原命令回退对照。Chrome 完整运行 584 帧、2,508 次图层像素对照、12 次切盘，全部零差异。
- 完整网页链路使用各自独立的旧/新 Controller、Renderer、Engine 和真实模块 Worker；测试程序根据坐标派发 64 次 Canvas click 事件，逐步比较 pending 和 settled 完整快照。另补六人最大棋盘 16 次事件，全部一致、零过期画面、正常落子复用 Worker。
- Controller/Worker 回归涵盖 101 次重复同步、5 次部分预览、完整结果、身份及规则变化、重开、取消、失败恢复、超时与旧回包；独立 Worker 子集结果 34 次与完整计算一致。
- 两端最终核心相同：`b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0`。小游戏最终构建成功，61 项回归中 58 通过；3 项旧 r4 fixture 失败的名称与断言逐字匹配已验证的旧基线。没有修改旧 fixture 或撤回此前多人重连修复来制造全绿。
- 小游戏合并版本另在 Chrome 单 Worker 中验证 4 个局面、每版本 3 轮，共 96 份完整响应摘要，全部一致。该检查比较旧核心/旧 runtime 和新核心/新 runtime 的整体，不混入独立 runtime 的九轮基准。临时本地测试服务已停止，用户原有 8765 服务保持运行。

`verify-territory-worker.mjs` 原有一项断言要求 `forceRender=true`。本轮先确认该项失败，再改为核对 renderer 收到完整精确领土；仍检查 pending 清除、一次同步及旧响应无副作用。实际是否绘制由完整指纹和浏览器像素/链路验证覆盖，不能用某个内部参数代替结果检查。

## 浏览器计时资格与剩余限制

`browser-pipeline-background.json` 的完整链路正确性通过，但多项画帧计时约为 1 秒，不能用于落子到显示的性能结论。文件名中的 background 不代表已证明标签页隐藏；补测开始、结束时 `document.visibilityState` 都是 visible，延迟原因未定位。

补测 `browser-pipeline-ready.json` 在非 pending 状态回调记录 `exactReadyMs`，不等待 requestAnimationFrame。六人 15 边棋盘两轮热样本中位数分别为旧版 353.6/413.4 ms、新版 155.2/170.0 ms。该值包含输入处理、Worker 计算和消息返回，只表示主线程收到完整精确数据；样本少且环境有调度限制，不能冒充屏幕上色时间。报告明确标记 `displayTimingEligible:false`。

另一个刻意分散落点的六人 15 边、72 步困难配方，候选仍需约 9.1 秒；带 CPU 采样的最终版本为 9.72 秒。旧版在 20 秒隔离限时内未得到完整结果，因此该例没有完成旧/新完整结果对照，也不能从超时值推算精确加速倍数。精确领土计算仍有长尾，不能宣称所有局面均无等待。

小游戏 Node 或 Chrome Worker 检查不证明微信原生 Worker、手机触摸/Canvas 帧率。最终状态是本地实现、验证与构建完成，微信真机与发布未运行。

## 证据与复现入口

- `engine/README.md`、`engine/receipt.json`：方法依据、九轮计时、边界及现有规则验证、困难案例限制。
- `web/README.md`、`web/receipt.json`：原生绘制几何和真实 Chrome 像素/绘制测量。
- `minigame-core/README.md`、`minigame-core/receipt.json`：窄增量整合、与小游戏独立旧核心的完整差分。
- `integration.json`：最终本轮源码与测试/报告哈希、父任务检查结果和小游戏最终构建收据引用。
- 小游戏工作区 `docs/verification/minigame-render-perf-20261022-r2/`：独立 runtime 基准、最终构建及 61 项回归收据。
- 同目录 `browser-integrated.json`、`browser-integrated-receipt.json`：真实 Chrome Worker 的整体结果对照和来源绑定，不能替代微信真机验收。

父任务可复现命令（从主仓根目录执行）：

```powershell
node --unhandled-rejections=strict 'web/web前端/tests/verify-controller-refresh-r2.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-pool.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-worker.mjs'
node 'web/web前端/tests/prepare-performance-r2-browser.mjs'
```

准备本地冻结文件后，在已有 8765 服务打开 `/tests/performance-r2-browser.html` 并点击运行；`?quick` 只测六人最大棋盘。冻结源码、原始轨迹、CPU profile、截图及构建包保存在各工作区忽略的本地产物目录，紧凑收据保留在本目录，第一轮证据保持原样。
