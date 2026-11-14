# 独立审查与验收

2026-11-14，F 独立审查席位请求配置为 `gpt-6.1-sol / high`。审查工作树为 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`，分支为 `codex/geometric-space-ui-20261114`，固定比较基线为 `0d3e9e04`。按原始执行要求、仓库约定、实际入口与原始差量复核。F 未修改应用源码、实施者测试或主控浏览器验收脚本，独立检查脚本及原始图片位于本机 `working/tmp/geometric-space-ui-20261114/f-review-browser.mjs` 和 `f-review/`。

## 审查发现与修正

1. 新增 15 席棋盘不变性样例缺少引擎要求的显式起点，执行时在任何断言前退出。B 已补全有效起点。独立重跑通过 15 类局面、每类 6 档装饰/动态组合、12,840 次命中核对。
2. Web 曲面的自动旋转按钮可在减少动态效果时重新启动连续动画。B 已禁用对应按钮并在事件入口增加保护，手动视角调整保持可用。独立真实 Chromium 的 WebGL 与 Canvas 降级路径均验证成功，包括直接派发点击事件。
3. Web 自动旋转进入后台后退出帧循环，返回前台未恢复。B 已接入 visibilitychange 的取消、恢复和销毁清理。独立检查记录静态 0 帧、主动开启 1 帧、后台 0 帧、前台恢复 1 帧、减少动态效果 0 帧、销毁 0 帧。
4. Web 的第 7–15 席缺少 Renderer theme 键，节点、实际连线和领土样式回退至同一 outline 色。ScorePanel 的对应 accent 映射亦不完整。B 与 C 已补全 15 席共享参数、Renderer、既有 PlayerPalette、CSS 变量、比分与行动方。独立重跑新增真实绘制颜色断言，并在三个实际视口通过正常开局入口启动 15 席六角对局，核对 15 种节点颜色、15 种比分颜色与全部比分卡，无横向溢出。截图位于 `f-review/webgl/web-*-15-seats.png`。

本次独立审查发现的上述四项均已修正并复验，未保留阻断项。

读取早期差量时亦检查了存储不可用路径。C 已在并行实施中将 localStorage 属性读取移入捕获范围。独立检查确认属性 getter 抛出时偏好加载返回默认值，保存返回失败状态，自动低成本档与系统减少动态效果正确解析。

## 语义与几何

原始差量没有改动 GameEngine、TopologyGameEngine、BoardView、规则状态编解码、AI 搜索、Worker 预算或训练来源。GameController 的差量为 Renderer 资源版本接线。装饰辅助模块仅接收绘制上下文、矩形与显示参数，未登记规则命中或修改引擎状态。真实逻辑连接、领土和曲面细分继续读取原规则与投影入口。

以下检查由 F 独立执行并通过。

```text
node web/web前端/tests/verify-board-presentation-v1.mjs
node web/web前端/tests/verify-topology-surface-visual-v1.mjs
node web/web前端/tests/verify-topology-controller-render-v1.mjs
node web/web前端/tests/verify-topology-autoconnect-v6.mjs
node web/web前端/tests/verify-web-presentation.mjs
```

覆盖三角、菱形、六角、15 席、圆柱、环面、扭转接缝、三角锥、圆锥、球面、克莱因瓶 atlas、双环面、双球及两类终局。完整状态、行动方、历史、合法步、正式分数、area/displayArea、赢家、真实命中与细分几何在显示切换前后相等。既有实际跨接缝路径、同端点多路径、自动连线与严格棋谱重放通过。

## 独立浏览器交互

```text
node web/tools/verify-geometric-space-review-browser.mjs
node web/tools/verify-geometric-space-review-browser.mjs --canvas
```

使用 Windows 隔离 headless Chrome，阻断外部网络，Vue 来自本机既有测试依赖。实际 Web 入口分别在 320×568、390×844、1440×900 完成显示控件操作、刷新持久化、Tab 焦点循环、Escape 关闭、焦点返回和完整规则状态对比。三个尺寸均无横向溢出、无页面异常。单独强制关闭 WebGL 后，真实 Canvas 近似遮挡路径的同组生命周期与状态检查通过。

独立查看了 Web 桌面及 320px 对局、致谢图片和 Mini 原生绘制图片。棋盘结构、分区、主动作、连续阅读与手机排列一致。Mini Node Canvas 图片存在已记录的 CJK 字体回退缺字，其图片证据范围限于几何布局。中文显示应使用主控真实浏览器预览证据核验。

## 阅读、缓存与原生适配

```text
node web/tools/sync-implementation-guides.mjs --check
node web/web前端/tests/verify-guide-content.mjs
node web/web前端/tests/verify-guide-reading.mjs
node web/web前端/tests/verify-guide-asset-fallback.mjs
node --test wechat/minigame/tests/geometric-presentation.test.mjs wechat/minigame/tests/topology-surface-software.test.mjs wechat/minigame/tests/topology-surface-cache.test.mjs wechat/minigame/tests/topology-touch-entry.test.mjs
node --test wechat/minigame/tests/reader-cache.test.mjs wechat/minigame/tests/reader-font-metrics.test.mjs wechat/minigame/tests/native-metrics.test.mjs
```

指南同步、双语主干、旧锚点、致谢原文和资源离线回退通过。前组 Mini 专项 9 项通过，包括实际软件曲面像素、遮挡、旋转、44px 显示热区、设置持久化、触摸、原生布局保存恢复。后组阅读缓存、真实字体测量与宿主安全区 10 项通过，共 19 项独立 Mini 专项无失败。

新增视觉使用纯数据与原创静态几何，字体采用本地宿主字体栈。曲面缓存键包含呈现参数，软件渲染销毁释放像素、深度及背景缓存，Web 销毁解绑观察器、输入与媒体监听。共享模块沿现有 Mini 打包依赖闭包进入产物，统一构建及最终包验证由主控执行。

## 验收边界

F 的独立检查覆盖源码差量、Node/mock 和真实浏览器。主控另行负责本次统一 Mini 构建、完整测试、包准备/验证、匹配基线的最终性能与包体比较，以及开局至结算/复盘/导出/恢复的完整浏览器闭环。相应结果应写入 ACCEPTANCE.md。微信原生宿主、真机、渠道上传、体验版、提审及公开状态按实际环境与收据分别记录。
