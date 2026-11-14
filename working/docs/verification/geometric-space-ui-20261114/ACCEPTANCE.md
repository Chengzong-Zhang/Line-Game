# 几何空间双端界面验收

## 来源与范围

本次候选来自 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`，分支为 `codex/geometric-space-ui-20261114`，起始提交为 `0d3e9e04be9f3b96fdc4f3e2418e05d8c6bdf77a`。该工作树开工时干净。主目录 `C:/coding/py/line game` 有大量既有改动，本次增量在候选工作树实施。

工作覆盖 Web 与微信原生 Canvas 的大厅、设置、棋盘、曲面、编辑、结算、复盘及阅读。共享参数和设计决策见 `working/docs/design/geometric-space-ui-20261114.md`。文章、原锚点、双语和致谢覆盖见同目录 `content-coverage.md`。

## 调度与责任

| 角色 | 请求模型与档位 | 责任 |
| --- | --- | --- |
| A | gpt-6.1-sol / high | 共享数据、实图分析、设计规范 |
| B | gpt-6.1-sol / xhigh | Web / Mini 棋盘、曲面、装饰隔离与命中 |
| C | gpt-6.1-sol / high | Web 应用壳、阅读、设置与控制器接线 |
| D | gpt-6.1-sol / high | Mini 原生应用壳、热区、安全区、阅读与显示偏好 |
| E | gpt-6.1-sol / medium | 正文、来源、双语与旧入口覆盖 |
| F | gpt-6.1-sol / high | 独立复核与收敛 |

全部子 agent 通过显式模型配置创建，使用独立精简上下文。工具返回了各任务的创建成功状态。主控沿宿主当前运行配置工作，环境没有提供主控模型切换接口或可独立核验的模型运行标识。并发始终为主控加至多三个子 agent。

## 自行确定的实现细节

- 基础字体使用本地字体栈与宿主中文回退。
- 空间视图默认静止，旋转按钮、拖动、缩放与视角复位继续可用。
- 装饰采用完整、简化、关闭三档，减少动态效果作为独立偏好保存。
- 玩家原稿正文和致谢沿既有唯一来源保留。原稿中 Harmony 与 hmy 的语言差异保留。

## 证据入口

原始截图、运行日志和基线快照位于 `working/tmp/geometric-space-ui-20261114/`。B 的固定棋盘与曲面测量位于 `working/tmp/geometric-board-20261114/`。这些路径为本机证据。

基线由 `git archive 0d3e9e04` 提取。Mini 构建额外复用了本机既有依赖和经构建器验证的模型权重。改前截图使用独立基线目录，改后使用当前源码，浏览器实例隔离，外部网络请求拦截。Vue 使用既有本机测试资源。

`web/tools/verify-geometric-space-ui-browser.mjs <source-root> <output>` 验证真实 Web 入口和 Mini 预览桥。Web 绘制时长使用强制同步的实际 Renderer 调用。Mini 时长在预览桥的 frame 回调内测量完整同步绘制，排除请求合并等待。初始化时间受本机缓存与负载影响，逐项保留原值。

## 当前验收记录

产品源码提交为 `279b5d75`，其前序为共享设计 `0fcceefb` 与棋盘呈现 `60e4f8b4`。后续提交收齐验证工具和本记录。运行时源码在最终浏览器验收期间的逐文件哈希保持一致，收据 `changedSinceStart` 为空。

| 实际检查 | 本次结果 |
| --- | --- |
| Mini `npm test`，含自动构建 | 788/788 通过，0 失败，0 跳过，67.27 s |
| Web 30 个受影响专项 | 30/30 通过，命令与退出码见 `receipt.json` |
| 后端八个相关测试文件 | 48/48 通过，保留四个既有 FastAPI 生命周期弃用提示 |
| 主控真实浏览器闭环 | 5 组通过，Web 1440/390/320 与 Mini 390/320，36 张最终截图 |
| 独立 WebGL 与强制 Canvas 路径 | 两组通过，分别覆盖三个尺寸、15 席、键盘焦点与旋转生命周期 |
| 独立阅读浏览器 | 10 组通过，24 张截图，双语、目录、全部致谢与状态保持 |
| 原生生产包拓扑开局 | `PASS_OFFLINE_NATIVE_HOST_BOARD_FLOW` |
| 原生生产包保存恢复 | `PASS_BROWSER_CHECKPOINT_RECOVERY`，四组故障与恢复检查 |
| 指南同步 | 六篇双语生成文章一致 |
| 离线候选准备及独立验包 | 35 个文件逐项通过 |

主控浏览器用真实 Canvas 输入完成两步落子。Web 在完整状态保存后刷新恢复，通过 PASS 终局、结算、棋谱下载、复盘定位及退出。Mini 使用 N5 双人真人固定局面，完成点选与确认、保存刷新、完整规则哈希恢复、PASS 结算及复盘返回。两个平台均用实际显示控件切换装饰与动态偏好，并核对刷新持久化。章节直达、阅读和显示切换保持完整规则状态。

Web 的三个尺寸另用真实 DOM 表单核验共享账号口令输入、一次错误重试、成功后继续、字段清空和存储无口令。该 UI 检查使用明确的合成 HTTP 响应。完整服务口令交换及账号绑定由编译后本地 HTTP/WS 场景核验。

原生生产包恢复检查实际注入存储读取失败、Worker 存档校验失败及中断写入，验证两份存档、前后台、重复打开与新 Worker 恢复。旧检查脚本曾只拦截 `STATE` 请求，已对接当前 `VALIDATE_SAVE` 协议，保留旧断言，并增加最新三步存档确实被校验的断言。该修改限于检查工具。

完整套件首轮的三项失败分别来自坐标按钮完整标题和旧身份色的测试预期。坐标按钮继续通过真实标签点击，领土测试按共享玩家颜色独立计算精确一次 20% 合成参考色，并覆盖浅底与产品暗底。修正后全套通过。独立审查的四项功能问题及复验详见 `independent-review.md`。

### 主要复核命令

以下命令从仓库根执行。Mini 的 npm 命令在 `wechat/minigame/` 执行。

```text
node web/tools/sync-implementation-guides.mjs --check
node web/tools/verify-geometric-space-ui-browser.mjs
node web/tools/verify-geometric-space-review-browser.mjs
node web/tools/verify-geometric-space-review-browser.mjs --canvas
node web/tools/verify-topology-reading-browser.mjs working/tmp/geometric-space-ui-20261114/reading-final
node wechat/minigame/tools/check-board-flow-browser.mjs working/tmp/geometric-space-ui-20261114/native-board-flow
node wechat/minigame/tools/check-checkpoint-recovery-browser.mjs working/tmp/geometric-space-ui-20261114/native-recovery-final
npm test
npm run release:prepare -- --terminal-admission ../../working/docs/verification/pass-discipline-20261025/combined-admission-v5-r2.json
npm run release:verify -- ../../local_artifacts/wechat-candidates/0.14.4-414d8f2de16c-j7DMDY
```

准备候选沿用当前产品已有的封存准入报告，构建器验证报告封印、策略文件哈希、四个原模型身份及其运行参数。报告保留其原有适用范围。本次 UI 工作没有新增训练或模型准入。

### 性能与包体

实际环境为 Windows、Node v22.22.3、隔离 Chrome 157.0.8103.78。二维与软件曲面的受控成对测量、24 次采样、初始化与工作数组记录详见 `board-rendering.md`。整理后的可版本化测量工具已由主控实际运行成功，复测逐轮样本保留在 `paired-reproduction.json`，原始 `paired-performance.json` 继续保留。

| 典型产品绘制，median / p95 ms | 基线 | 候选 |
| --- | --- | --- |
| Web 1440 | 0.30 / 1.80 | 0.20 / 0.60 |
| Web 390 | 0.30 / 0.50 | 0.20 / 0.80 |
| Web 320 | 0.30 / 0.80 | 0.20 / 0.50 |
| Mini 390 | 0.80 / 1.10 | 0.90 / 1.60 |
| Mini 320 | 0.90 / 1.10 | 1.50 / 3.10 |

这些产品页面测量保留当次系统负载，初始化原值见收据。Web 初始化约 577–905 ms，Mini 约 221–236 ms。Web 两帧输入反馈约 27.8–35.2 ms，该指标包含浏览器帧等待。Chrome 近似 JS heap 采样为 Web 16.3–20.5 MB、Mini 6.4–6.6 MB，范围和基线逐项记录在收据，采样没有强制垃圾回收。GPU、进程总内存和微信设备内存待宿主测量。

N15、15 人、631 点、48 手的最大常规棋盘候选 median / p95 为 5.54 / 6.54 ms。最大软件曲面存在可测量的耗时增长，首轮旋转缩放 median 增长约 7.9% 与 13.7%，复测约 3.1% 与 2.8%。double-torus 的 quiet 档 p95 在两次测量中为 85.7 与 92.2 ms，超过 83.3 ms 的参照预算。初次公共几何准备另需约 2.38 / 5.18 s。静止默认、几何复用及装饰降级已接入，真实宿主流畅度仍需设备验收。

离线主包由 2,556,629 变为 2,567,863 字节，总包由 20,710,445 变为 20,721,679 字节，增加 11,234 字节，约 0.054%。共享参数、棋盘呈现辅助模块与 Mini 原生装饰模块均进入实际构建依赖闭包。

### 候选与交付入口

离线候选为 `0.14.4-414d8f2de16c-j7DMDY`，本机导入目录为 `working/local_artifacts/wechat-candidates/0.14.4-414d8f2de16c-j7DMDY/project`。其本地状态为 `PREPARED_LOCAL_NOT_UPLOADED`，独立验证为 `PASS_CANDIDATE_FILES`。规则仍为 `surface-v1`，同时保留 `territory-v2/v3`，基础库配置为 3.17.4。

在线候选为 `0.14.4-cc5f8fd9f7e5-1ozQ4M`，包体为 20,721,724 字节，配置既有服务地址 `https://lifelinegame.cn`。该配置通过隔离本地 HTTP/WS 场景验证。正式微信登录与公网对局仍对应各自实际宿主阶段。在线候选与场景命令、产物及结果哈希见 `online-integration.md`。

本地编译后联机检查已通过同意与拒绝登录、真实 HTTP/WS 双端落子、阅读中同步、悔棋投票、完整哈希回退与重落、前后台重连、PASS 终局、结算返回、复盘、重赛、认输、离开房间、账号绑定及解绑。认证身份为本次新建的合成测试身份，数据库与进程在测试结束后清理。测试中的 Mini 直接加载冻结候选的主包及 Worker，通过绘制后的实际触摸坐标操作。

旧联机场景对账号弹窗、房间设置、同意版本、复盘入口和离开房间的断言与当前产品流程发生漂移。回归工具已对接实际可见控件及服务契约，增加真实滚动、完整身份验证、悔棋与最后成员离开关闭房间的检查。原始失败运行与最终成功运行分别保留，应用源码与冻结候选在适配期间保持一致。

| 阶段 | 本次状态 |
| --- | --- |
| 源码整合 | 本地候选分支已提交 |
| Web 静态入口与真实浏览器 | 通过 |
| Mini 构建与离线/在线候选验包 | 通过 |
| 双端本地 HTTP/WS | 通过，使用合成身份 |
| GitHub 推送 | 本次未执行 |
| Web 线上激活 | 本次未执行 |
| 微信开发版上传 | 本次未执行 |
| 微信体验版配置 | 待核验 |
| 微信开发环境与真实宿主 | 待核验 |
| 真机或云测 | 待核验 |
| 提审 | 本次未提交 |
| 公开发布 | 本次未执行 |

当前会话的外部操作要求限定为沿已有授权执行，本次交付停留在已提交代码和已验证本地候选。进一步渠道工作对应具体步骤为候选上传/激活、管理员确认体验版路由与测试成员、真实设备验收，再按渠道流程提审和公开。软件曲面的大尺寸初始化、尾部帧耗时和 GPU/总内存应在该设备验收中核对。

### 代表性图片

- Web 大厅与对局位于 `working/tmp/geometric-space-ui-20261114/after/web-zh-1440-lobby.png` 和 `web-zh-1440-game.png`。
- 手机 Web 位于同目录 `web-en-320-game.png`，完整致谢位于 `web-zh-390-thanks.png`。
- Mini 位于同目录 `mini-zh-390-game.png`、`mini-zh-390-setup.png` 和 `mini-zh-390-result.png`。
- 15 席正常开局截图位于 `working/tmp/geometric-space-ui-20261114/f-review/webgl/`。
- 固定局面的双端前后棋盘图位于 `working/tmp/geometric-board-20261114/`，使用 `baseline-composited-` 与 `candidate-composited-` 前缀。
