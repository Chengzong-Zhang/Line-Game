# 手机本地离线路径静态审计

核查对象：`codex/high-level-ai-20261117`，HEAD `fb7344b6f68dca8bbf4a8472450b683d81dff9ec`；只读源码与既有平台工程，未运行浏览器、打包或修改源码。本报告不是离线实测或设备验收。

## 结论

- 普通 Web 的 `index.html` 加载带 `20261114-geometric-space-r1` 查询参数的 CSS 和 `main.js`。`main.js` 先检查已注入的 `globalThis.Vue.createApp`，否则按三个 HTTPS CDN 顺序下载 Vue，然后动态导入拓扑引擎、BoardView 和 OnlineApp；全失败显示启动错误。没有预注入、未命中可用浏览器缓存时，外网被切断会阻碍启动。
- `index.html` 的 MathJax 脚本来自外网；`OnlineApp.js:3023` 只在指南阅读器存在且 `typesetPromise` 存在时调用。静态路径表明它不阻塞本地对局，但离线指南数学排版可能不可用。应通过实际浏览器验证脚本失败不会带来意外。
- 代码搜索未在当前 `web/` 应用中发现 service worker 注册或 fetch 缓存拦截。`?v=` 只是资源版本化，不能保证离线缓存完整或永久可用。首次联网访问后仅关闭外网、仍保留本机 localhost 服务，只能证明在该服务可达时不依赖远端，并不能证明手机脱离服务器后的离线冷启动。
- `LocalGameSession.js` 使用浏览器 localStorage，普通局 key 为 `lifeline-local-game-session-v1`，拓扑局为 `lifeline-topology-local-game-session-v1`；`OnlineApp.js` 创建时读取，正常 solo 状态变化后保存，失败反馈并保留内存历史。浏览器数据按来源隔离，换 host、端口、协议、安装宿主或清除数据不能假定存档可见。需验证真实刷新及恢复，不以 mock 测试代替。
- 同设备多人真人局不要求加载 AI 权重；若使用 AI，`AIWorker.js`、Worker 递归模块以及对应模型 manifest、权重按所选模式加载；研究模型和 ModelFreeAI 的 manifest 与权重通过相对 URL fetch。领土等 Worker 也可能按路径加载。离线包应覆盖实际功能的静态、动态模块和 Worker 依赖，不能仅复制首屏文件。

## 已有方案与最小修复边界

独立工作树 `C:/Users/zcz/.codex/worktrees/lifeline-mobile/line game` 的 `mobile/tools/build-web.mjs` 将 Vue、MathJax 和字体本地化，使用 manifest/closure 检查并适配原生宿主；`mobile/node_modules/vue/dist/vue.global.prod.js`（3.5.44）、MathJax（3.2.2）及本地许可证现存。但该树大量未提交改动，版本不同；旧 dist 未核实覆盖当前源码。此构建脚本会递归清理其 `mobile/dist`，本审计未运行。不能直接发布旧包或覆盖该工作树。

若只需在本机服务可达、外网断开时验证，复用现有本地 Vue 及其许可证到受控候选，并让入口优先使用本地 Vue；指南要求公式时同样本地化 MathJax。然后按当前版本核对依赖闭包、修改资源版本并在真实浏览器验证。此修复不等于完整手机离线安装。

若需手机离开该服务器后冷启动，需要设备本地资源宿主（沿现有 Android/Harmony 移动包并对齐当前源码），或在受支持安全来源实现完整且可验证的离线缓存方案；版本更新、失败回滚和依赖闭包须明确。localhost 的安全上下文例外仅适用于设备自身 localhost，手机访问电脑局域网 HTTP 不能默认获得 service worker 能力。不要依赖浏览器普通缓存的偶然命中。应先区分交付形式及设备环境，再选现有宿主或受控缓存方案。

## 验收步骤（待执行）

1. 记录精确候选、资源版本、浏览器与来源；先备份已有存档，确认真人席位与棋盘设置。
2. 本机可达性测试：保持该静态服务可达，阻断所有外网及第三方 CDN，冷开新页面；检查启动、选真人、落子、换手、重新开始及刷新恢复，确认资源来自候选且无意外远程依赖。该项不声称脱离本机服务。
3. 真正设备离线：安装或预缓存完整候选后，彻底退出应用/关闭标签；断开外网及原静态服务器访问，重新启动设备上的同一来源入口，检查资源请求无网络兜底，再完成真人对局、重开、落子、退出/重新进入后的状态恢复。设备存储不可用时验证失败提示，不清除已有数据。
4. 若声明支持指南公式、AI、提示或拓扑，逐项覆盖动态资源、Worker、模型与离线交互；网络联机不属于离线真人对战。记录未覆盖范围、资源缺失及真实设备/浏览器结果。
