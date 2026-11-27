# 三路性能优化与整合验收 — 2026-10-22

本轮由三个子任务分别负责底层精确计算、网页渲染、微信小游戏渲染与单 Worker 调度，主任务负责交叉审阅、Chrome 像素对照和两端整合。**本地实现已完成；本轮没有部署服务器、上传微信版本、提交或推送。**

主仓：`C:/coding/py/line game`，分支 `codex/ai-improvement-recovery-20261021`。
微信工作区：`C:/Users/zcz/.codex/worktrees/wechat-minigame/line game`，分支 `codex/wechat-minigame`。
两个工作区已有其他未提交工作，本轮使用开始时冻结的实际源码作基线，未用旧 Git HEAD 代替，也未覆盖其他任务的多人 AI、重连修复或发布工作。

## 实际改动与结果

| 方向 | 保留的实现 | 本机同条件结果 |
| --- | --- | --- |
| 底层精确计算 | 整数坐标索引；泛洪队列长度直接计数；单次领土计算复用同源 BFS | 六人九阶全部领土计算 573.90 → 385.32 ms；六人十五阶 713.03 → 541.90 ms |
| 网页渲染 | 复用布局、节点分组、边解析；相同显示输入提前返回；内容变化正确失效 | 六人十五阶准备阶段 0.9524 → 0.1338 ms；Chrome 诊断绘图 10.2 → 8.7 ms；重复刷新 0.55 → 0.06 ms |
| 微信小游戏 | 复用唯一空闲 Worker；缓存边投影与静态触摸格点 | 相同 8 条请求的 Worker 启动次数 8 → 1；Node Canvas 六人九阶 2.966 → 2.275 ms，十五阶 5.415 → 5.133 ms |

底层数字是 Node 顺序计算所有玩家的成本；不是网页并行 Worker 的落子到显示时间。三人三角十五阶计算 50.37 → 49.88 ms，基本持平。

网页 Chrome 155 检查使用相同 `willReadFrequently` Canvas 后端，计时含强制像素读回；不能等同于生产默认 GPU 帧耗时。六人九阶诊断绘图本次为 7.7 → 8.2 ms，未改善；重复刷新为 0.17 → 0.02 ms。全部六组数据均保留，不能宣称所有场景绘制都更快。

小游戏计时使用 Node v22 与 `@napi-rs/canvas`。单 Worker 对照使用同一个冻结 Worker 包、同样消息和结果哈希；后续请求中位数三轮分别为 399.3 → 252.0、411.3 → 265.4、396.5 → 275.9 ms，包含启动、重放、快照及消息传输。它们不是微信真机结果，也不能与底层计算百分比相加。

## 规则与画面保持

- Web 和小游戏分别对各自优化前源码完成差分：每端 316 个局面、1,250 份完整领土、19,624 个坐标、1,408 个墙集合；覆盖 v1/v2、2–6 人、攻击、清除、终局、自定义起点、完整历史与异常恢复。比较有序多边形、离散面积、显示面积及状态哈希。
- 网页 536 次 Canvas 指令比较通过；真实 Chrome 完整验收 368 帧、1,860 次图层逐像素比较、12 次切盘全部通过。覆盖领土分批到达、同 revision 对象内修改、叠色、主题、尺寸、DPR 和销毁。
- 小游戏 32 组 Canvas 绘制指令及 RGBA 完全一致，另测同对象修改和 20 次平移；Worker 生命周期、取消、超时、故障、旧回包、重开、前后台有定向回归和独立代码审阅。
- 主任务重新运行 `verify-territory-v2.mjs` 与 `verify-territory-pool.mjs` 均通过，含 34 次 v1/v2、两种棋盘的精确子集回包。测试装载器只为另一任务新增的 `MultiplayerRuntime` 导入添加明确抛错的未使用 stub，未削弱任何断言。
- 小游戏核心采用三方合并，只接入这轮精确计算改进，保留其已有 envelope/周长剪枝及今日多人重连修复。已构建主包与单 Worker 包。

最终小游戏整合回归 56 项：53 项通过，3 项旧 r4 棋谱哈希断言失败。使用优化前 `9d88e271…` 引擎、原测试和原 fixture 原样复现了相同三个失败，断言 expected/actual 差异逐字相同，归类为 **BASELINE_ALREADY_FAILING**，不是本轮新增差异。没有改写冻结 r4 数据或回退重连修复。完整记录见 [小游戏核心整合](minigame-core/README.md)。

本轮未改变规则、计分、路径枚举顺序、AI 深度/候选预算或 Canvas 叠色顺序。没有使用近似领土或猜测颜色来换取速度。

## 尝试中没有采用的方案与验证限制

小游戏首版给每个绘制格点增加投影查表，六人大盘未获收益，十五阶反而约慢 5%；最终收缩为边字符串与触摸定位缓存，原结果保留在 `projection-attempt.json`。未将此前像素不一致的脏矩形方案重新启用。

小游戏第一次全盘随机轨迹准备约 90 秒未完成，已终止，尚未进入正式计时，也未定位到具体慢阶段。后续用可复现的固定中局和按出生点选择合法步的配方。因此不能根据这些固定样本宣称所有复杂深局面都不会卡顿。

Web 真实 Chrome 已完成。小游戏 Chrome 补充检查启动了只读回环服务，但浏览器工具通道随后断开；标签页创建、列表和重初始化均失败，记为 `NOT_RUN_TRANSPORT_FAILURE`。其 Node Canvas 结果已完成，不能替代微信开发者工具或 Android/iPhone 真机。临时小游戏画布服务已停止。

## 证据与可复现入口

- [底层实现、全部计时与正确性](engine/README.md)
- [网页缓存与 Chrome 全量验收](web/README.md)，[浏览器 JSON](web/browser-full.json)
- [小游戏核心合并与基线失败复现](minigame-core/README.md)
- [主任务 Web 整合收据](integration-web.json)
- [本轮 Web 两文件相对冻结基线的窄差异](web-source-changes.patch)
- [小游戏绘制/调度证据](<C:/Users/zcz/.codex/worktrees/wechat-minigame/line game/docs/verification/minigame-render-perf-20261022/README.md>)

截图留在本地 `local_artifacts/parallel-performance-20261022/web-browser-full.png`；原始日志、冻结源副本、构建包与截图不进入普通 Git 历史。此目录保留紧凑结果、源哈希、验证命令与差异。

本轮源哈希：Web Engine `1545a4678e488057d70b5b3f038a42c9393b17b125afb2e45f769acd45d85b5c`；Web Renderer `098137d623c5d3e9140f46ada435e7aa5fe083bbfb38b5c463e0d00fba1912a4`；小游戏合并 Engine `36a29ec9aea590cf790fae6f8e36d486ff90574e5e1a4bbaa54a543661fde06b`。其他源码及工具哈希见各子目录收据。
