# 几何空间界面发布独立复核

2026-11-14 北京时间 18:47，复核工作树为 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`，分支为 `codex/geometric-space-ui-20261114`，起始 HEAD 为 `beea1ab881d514c4c57c12af058aca2d2c19a9fe`。起始工作区干净。已读取适用 AGENTS、lifeline-dev 及平台发布参考。

## 已验候选

在线候选为 `0.14.4-cc5f8fd9f7e5-1ozQ4M`，目录为 `working/tmp/geometric-space-ui-20261114/online-candidates/0.14.4-cc5f8fd9f7e5-1ozQ4M`。当前文件校验为 `PASS_CANDIDATE_FILES`，35/35 文件相符。独立逐项读取候选 `sourceHashes` 后，224/224 来源文件匹配现场，缺失与漂移计数均为 0。随后本席按主控指令更新准备器的版本说明，详见元数据段。

| 工件 | SHA-256 |
| --- | --- |
| candidate.json | `4f9f83071e8765b4560f2760aa934c452fbaab853c6ffcd682590e7fd3fcaf0f` |
| dist/game.js | `bc7536e38a0517076193f9582a2ab3222a9e12b2d2cd4d39a6d6a0f4d0555a44` |
| dist/workers/index.js | `3591823d403b7db6fcf4d2ef6d0bcdefa0beac72621dee0cb585e9d98289e37a` |
| dist/build-manifest.json | `cc5f8fd9f7e5a0427cded36aa1ffe8f8c7925fbf5c02c314be797bec633283cb` |

包体 20,721,724 字节，主包 2,567,908 字节，在线地址 `https://lifelinegame.cn`，基础库 3.17.4，账号 `wxf986ac5d7e8bb8a0`。候选包含 project 配置、完整运行依赖闭包、模型分包、指南图片、第三方声明和本地导入说明。配置保持域名校验。

## 覆盖上一上传及当前上游

上一官方上传为 2026-11-13 robot 2 的 `0.14.4-6540655cae92-jtg3pc`，绑定 `working/docs/verification/player-feedback-release-20261113/wechat-final-candidate.json`。本次逐项比较其 220 个来源与当前候选 224 个来源，187 项相等、33 项改变、0 项删除、4 项新增。

规则与 Worker 的差异来自 UI 开工基线已有的 `35914e23` 显式 `simple-rays-v6` 自动连线修复，另包含 `cbf07400` 领土一次合成与 `8f88a0af` 双端连续阅读。这三个提交均位于上一上传记录提交 `65acdf01` 之后、UI 起点 `0d3e9e04` 之前，交付范围见 `working/docs/verification/topology-reading-20261113/DELIVERY.md`。本次上传因此也将包含这些已验收更新。UI 起点到当前 HEAD 的差异未修改 GameEngine、TopologyGameEngine、AI 策略/参数、状态协议、会话/网络或后端服务源码。

上一上传来源与 `65acdf01` 的 Git 对照中，198 项逐字节匹配。17 项模型权重与 4 项安装依赖由本机提供，Git 不持有这些文件。生成库文件 `wechat/minigame/src/library.js` 与该提交中的版本不同，但上一冻结候选与本次候选对此文件记录的 SHA 相等，现场亦与冻结 SHA 相等。候选之间没有该文件回退。

全部 23 个 `dist/models/` 文件及完整 `terminalAdmission` 对象均与上一上传相等。模型与准入来源沿用原适用范围。当前候选 Worker 为 `3591823d…`，上一上传 Worker 为 `2d093c425c988a25cba6290dd674909766628e30ba3bd009d331ce762b0bb461`，差异与上述显式 v6 更新对应。

只读 `git ls-remote --heads origin main codex/geometric-space-ui-20261114` 返回 main 为 `ba666b1bedee52043153989cbecefa5c60dfeeaa`，目标 feature 分支尚无远端引用。`git merge-base 0d3e9e04 ba666b1b` 返回 `ba666b1b`，当前 UI 来源包含该上游基线。

## 元数据修正与版本身份

冻结候选的 `uploadDescription` 沿用了上一批 AI/复盘修复说明。本席按主控指令仅修改 `wechat/minigame/tools/prepare-candidate.mjs` 的该常量为以下文本。

> 生命线策略棋：更新几何空间界面与玩家配色，优化棋盘曲面、双语阅读和显示偏好，完善拓扑自动连线与领土呈现，保留旧棋谱和存档兼容。

`node --check` 与 `git diff --check` 通过。旧冻结候选保留原字节。主控需经现有准备入口创建新候选，记录新 candidate/manifest/source SHA，并比较运行主包、Worker、模型等原 35 项发布文件中除清单元数据外的运行字节。这个说明变更会改变准备器来源哈希，旧候选的来源快照因此对应修正前准备器。

已有 0.14.4 证据只确认开发版上传及预览，原回执将体验版、真机、提审和公开列为待完成。本席没有当前微信后台公开版本的读取渠道。仓库 CI 接口将版本作为字符串传给官方 SDK，并用 candidate ID、candidate 回执 SHA 与文件 SHA 区分包，未设置版本号唯一性或必须递增的依赖。当前验包和计划均接受 0.14.4。本次证据没有形成必须升版本号的技术条件，实际上传与后续平台反馈由发布执行者记录。

## 本次执行的检查

| 命令或独立检查 | 当前结果 |
| --- | --- |
| `node wechat/minigame/tools/prepare-candidate.mjs --verify <上述候选>` | 退出 0，35/35 |
| `planTransfer({candidateDirectory, online:true})` | `PLAN_ONLY_NO_KEY_READ_NO_NETWORK` |
| Node 独立 SHA-256 遍历 224 项 sourceHashes | 修正说明前 224/224 |
| Node 对照上一候选全部来源、23 项模型文件与准入对象 | 上述覆盖结果 |
| `node --test wechat/ci/tests/transfer.test.mjs` | 退出 0，8/8，20.34 秒 |
| `node --test wechat/ci/tests/quiet-transfer.test.mjs` | 退出 0，2/2 |
| `node web/web前端/tests/verify-board-presentation-v1.mjs` | 退出 0，15 个夹具、每个 6 种组合、12,840 次命中检查 |
| `node web/web前端/tests/verify-web-presentation.mjs` | 退出 0，偏好/损坏存储/减少动态/CSS 参数 |
| `node --check wechat/minigame/tools/prepare-candidate.mjs` | 退出 0 |
| `git diff --check -- wechat/minigame/tools/prepare-candidate.mjs` | 退出 0 |

CI 的 8 项检查使用模拟 SDK 与临时本地构建夹具，覆盖计划无密钥访问、包篡改拦截、账号不匹配拦截、仓库内密钥拒绝、副本隔离、预览文件验证、结果不完整保留和敏感错误脱敏。实际传输入口只有 `preview` 与 `upload`，计划默认路径不加载 SDK，在线候选须显式 `online`，外部执行须显式 `execute`。上传期间重新逐项校验副本，收据区分开发版、体验版、审核和公开，失败无自动重试。

## 已知设备验证重点

已阅读本次 ACCEPTANCE、receipt 与 online-integration。既有本地验收覆盖 Web/Mini 界面、保存恢复、回环真实 HTTP/WS、双端同步、悔棋、终局与复盘。该证据的微信身份采用合成测试身份。

最大软件曲面 double-torus quiet 档 p95 最高记录为 92.2 ms，公共几何初始化最高约 5.18 秒。其设备检查重点为冷启动、首次切换曲面、静止/旋转/拖动缩放、减少动态与装饰偏好、前后台恢复，以及 GPU/进程内存与真实联网登录。静止默认与几何复用已接入。已接受的功能验收及后续授权继续由主控执行，设备检查应保留实际结果。

本席本轮范围为独立审查、本地限定检查、一行准备器说明修正及本文。发布阶段的实际候选重建、Git 交付、官网激活、官方上传与后续渠道状态由主控的独立发布回执确认。
