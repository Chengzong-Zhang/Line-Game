# Mini 原生界面实施核验

2026-11-14，Role D，调度模型为 gpt-6.1-sol / high。工作树为 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`，分支为 `codex/geometric-space-ui-20261114`，实施基线为 `0d3e9e04`。

## 已接入的真实入口

- 应用清屏和主按钮使用共享 `MINI_THEME` 与 `PRESENTATION_TOKENS.states`，面板采用深蓝黑、实色层次、细边框与切角主操作。背景网格、角标和原创小型球壳保持静态。
- 原生棋盘、对战、指南、教程四舱与设置、编辑器工具、状态、结算、复盘、模型、资料库和原生微信资料授权按钮覆盖同一配色。棋盘配置标题的小型球壳复用已有标题空间。
- 显示页新增真实 44px 操作。几何装饰按 full → quiet → off 循环，动态效果切换 full / reduced，沿既有写后读验证存储入口持久化。旧记录保留布尔字段并补全显示参数，非法值回退 full / full。
- `display.presentation` 传入棋盘和曲面入口，曲面绘制缓存键包含两个偏好。三维预览默认静止，玩家可主动开启自动旋转。reduced 时关闭自动旋转入口与计时器，手动旋转、拖动、双指和缩放入口继续可达。
- 连续阅读正文、目录、缓存、滚动、图片回退和隐私取消生命周期沿既有入口。此角色仅修改呈现颜色与阅读容器。

## 专项结果

以下命令在 `wechat/minigame` 执行，共 116 项通过，0 失败，0 跳过，耗时 42.71 秒。

```text
node --test --test-timeout=180000 tests/geometric-presentation.test.mjs tests/board-controls-v2.test.mjs tests/inline-number-input.test.mjs tests/user-info-platform.test.mjs tests/native-metrics.test.mjs tests/cabins-ui.test.mjs tests/reader-font-metrics.test.mjs tests/reader-cache.test.mjs tests/reading-flow.test.mjs tests/replay-transport.test.mjs tests/desktop-input.test.mjs tests/board-editor-unified.test.mjs tests/guide-cabin.test.mjs tests/help-result.test.mjs tests/play-options.test.mjs tests/turn-order.test.mjs tests/ui-overlap.test.mjs tests/replay-settings.test.mjs
```

覆盖 320×568、390×844、430×932 的双语安全区、真实操作热区、原生宿主指标、鼠标触摸去重、滚动、目录直达、最后一位致谢、正文完整性、真实 Canvas 字体测量、缓存失效、隐私迟到确认、保存恢复、AI 取消、回放与终局正式分数。

上述组合完成后，主控要求三维默认静止与 44px 曲面工具。该小增量通过 `node --check wechat/minigame/src/app.js`。B 负责同步更新三维交互专项中的静态默认断言并复验。最终统一构建和完整回归由主控串行执行。

早期核验发现新增 110px 球壳行改变固定滚动揭露位置。实现已改用标题区小球壳，原有滚动回归通过。两个旧配色断言更新为当前共享玩家色及暗底色块，操作顺序回归通过。

## 绘制证据与边界

本地原生 Canvas 绘制记录位于 `working/tmp/geometric-space-ui-20261114/mini-native-draw/`。390 中文与 320 英文各包含 game、setup、display、guide、thanks、reader 六张图，DPR 为 2。该 Node Canvas 环境的 CJK 字体回退缺字，图片仅用于检查几何、边界和控件布局。中文实际显示采用主控的隔离 Chromium 截图验收。

原生微信宿主、真机、渠道上传和体验版需要相应环境核验。该角色未执行渠道操作。

## 修改范围

- `wechat/minigame/src/app.js`
- `wechat/minigame/src/screens.js`
- `wechat/minigame/src/cabins-ui.js`
- `wechat/minigame/src/help-ui.js`
- `wechat/minigame/src/display.js`
- `wechat/minigame/src/presentation-ui.js`
- `wechat/minigame/src/reader-flow.js`
- `wechat/minigame/src/replay-ui.js`
- `wechat/minigame/src/board-editor-ui.js`
- `wechat/minigame/src/turn-order-ui.js`
- `wechat/minigame/src/ladder.js`
- `wechat/minigame/src/user-info-platform.js`
- `wechat/minigame/preview/index.html`
- `wechat/minigame/preview/host.js`
- `wechat/minigame/tests/geometric-presentation.test.mjs`
- `wechat/minigame/tests/board-controls-v2.test.mjs`
- `wechat/minigame/tests/inline-number-input.test.mjs`

棋盘、拓扑棋盘、软件曲面及 vendored 三维渲染由 B 单独维护。

## 生产包集成回归修正

主控完整套件首轮发现 `production-worker.test.mjs` 双语用例停在显示坐标开关的旧标题定位。新版实际控件将标题和状态合并为“坐标 · 关闭”或“Coordinates · Off”。测试已按完整当前标题等待并点击真实控件，继续核验持久化 `coordinates === true` 以及后续落子、认输、结算、保存和回放。操作行为与等待预算保持原有要求。

```text
node --test --test-timeout=180000 tests/production-worker.test.mjs
```

结果为 2/2 通过，0 跳过，耗时 2.64 秒。该修正仅更新测试定位，生产源码与构建包保持当轮集成来源。
