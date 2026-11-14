# Web 几何空间界面集成记录

2026-11-14，角色 C，配置为 gpt-6.1-sol / high。工作树为 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`，分支为 `codex/geometric-space-ui-20261114`，设计前基线为 `0d3e9e04`。

## 实现

- `OnlineApp.js` 接入品牌顶栏、局面标题、中央棋盘、开局入口、实时比分侧栏、手机紧凑比分与导航。原有设置、本地与 AI 配置、联机、教学、结算、棋谱与复盘入口继续由原组件和流程处理。
- 新增 `WebPresentation.js`，从共享参数设置 CSS 变量，保存显示偏好，并解析系统减少动态效果与低性能或省流量设备的自动降级。品牌球壳由独立静态 Canvas 绘制，不进入棋盘图、命中表或规则状态。
- 将显示偏好传至实际棋盘 Renderer、曲面预览、拓扑编辑器及结算预览。`full/quiet/off` 和 `full/reduced` 的解析结果沿 B 提供的接口传递。
- `styles.css` 为实际应用组件建立深蓝黑分层、细网格、定位角、稳定边框和局部电蓝动作。手机继续纵向滚动，比分自然换行，主动作保留 44 像素热区。表情入口折叠后仍提供全部原有动作。
- 设置弹窗增加标题、焦点循环与关闭后焦点恢复。阅读器增加就地语言切换和致谢分组目录，正文按原顺序连续阅读。原指南、公式、代码、图片、旧锚点、离线回退和致谢文件均沿现有内容入口取得。
- 全部 15 席的 CSS 变量、比分、行动方、开局席位、行动顺序和起点预览复用 `PlayerPalette.js` 与共享颜色。补齐第 7 至 15 席的双语名称，学术风格采用编号节点。前六席原命名保留。
- 入口及本次修改的依赖采用 `20261114-geometric-space-r1` 资源版本。`GameController.js` 的改动仅更新 Renderer 导入版本。

## C 维护的文件

`web/web前端/OnlineApp.js`、`styles.css`、`main.js`、`index.html`、`GameController.js`、`WebPresentation.js`、`PlayerPalette.js`、`OnlineAppI18n.js`、`LocalPlayerSetup.js`、`StartingPointSetup.js`、`TurnOrderSetup.js`，以及 `tests/verify-web-presentation.mjs`。

共享参数由 A/B 维护，棋盘与曲面渲染由 B 维护。此次界面没有修改指南和致谢原稿。

## 验证

以下命令在本工作树根目录运行并通过。

```text
node --check web/web前端/OnlineApp.js
node --check web/web前端/main.js
node web/web前端/tests/verify-web-presentation.mjs
node web/tools/sync-implementation-guides.mjs --check
node web/web前端/tests/verify-guide-content.mjs
node web/web前端/tests/verify-guide-reading.mjs
node web/web前端/tests/verify-guide-asset-fallback.mjs
node web/web前端/tests/verify-topology-guide-v1.mjs
node web/web前端/tests/verify-topology-controller-render-v1.mjs
node web/web前端/tests/verify-fifteen-players.mjs
node web/web前端/tests/verify-local-player-setup.mjs
node web/web前端/tests/verify-unified-player-shapes.mjs
```

`verify-turn-order-setup.mjs` 使用已有 Vue 测试依赖运行并通过。该脚本的独立运行需要提供 Vue 的模块位置。此次运行将 `NODE_PATH` 指向 `working/tmp/player-feedback-20261112/vue-test-deps/node_modules`，没有新增安装或提交依赖目录。

显示偏好回归覆盖无效值、损坏 JSON、读取或写入存储抛错、系统与低成本解析、15 个不同身份颜色、双语名称和共享 CSS 参数映射。

C 的隔离 Chromium 实测通过中文 1440×900、中文 390×844、英文 320×568 三组。覆盖真实入口启动、大厅、开局设置、本地开局、规则、完整致谢、拓扑直达锚点与键盘焦点。三组均无页面运行错误和页面横向溢出，阅读前后的完整规则状态相等。原始 15 张截图和收据位于 `working/tmp/geometric-space-ui-20261114/web-shell-after/`。最后一次收据的三组绘制中位数为 0.2、0.2、0.3 ms，p95 为 0.7、0.6、0.5 ms，每组 80 次。这些是受限空局绘制测量，完整性能比较由主控的同条件验收记录承接。

主控维护 `web/tools/verify-geometric-space-ui-browser.mjs`，最终集成截图、显示偏好实际操作与刷新恢复、落子、保存恢复、PASS 结算、导出和复盘验收以其最新收据为准。C 的临时检查脚本沿该工具的真实入口构建，保留在临时目录。

## 实施取舍与环境

字体采用共享规范的本机字体栈，删除原全局 Google Fonts 请求。球壳和背景采用静态绘制，显示偏好与联机设置、存档规则和棋谱相互独立。开局形状处理补齐已有界面中的菱形入口，相关现有统一棋盘测试通过。

验证环境为 Windows 上的隔离无头 Chromium。小游戏宿主、真机、线上 Web、账号联机服务和渠道阶段由主控分别验收。本角色没有执行提交、推送、部署、上传或渠道操作。
