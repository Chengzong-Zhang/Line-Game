# 复盘、校验与导出修复验收

## 现场与复现

- 基线为本次任务分支起点 `ba666b1b`。玩家尚未提供能确认属于原故障的棋谱、平台版本和设备记录。
- 检查 Downloads 中 10 份既有导出，文件时间为 2026-09-21 至 2026-11-01。8 份通过完整规则校验。2 份 9 月 21 日旧文件缺少必需的事件效果字段，原验证器抛出 `canonicalize(undefined)` 异常。
- 实际 `GameController.restoreMatchState` 从第 10 步到第 11 步执行 11 次 `playMove`。新增回归在修复前稳定失败，修复后只执行 1 次。
- 拓扑事件说明原来每个游标都重新解码地图、建立引擎并从第 0 步计算效果。顺序查看 n 步执行 n(n+1)/2 次动作，修复后执行 n 次，已查看步骤随机跳转执行 0 次额外效果动作。
- 播放与下一步均显示 `▶`。现使用已有的“播放 / 暂停”双语文字。

## 修改

- `GameController.restoreMatchState` 仅在显式文档身份、只读、本地复盘中启用检查点。每 16 步及访问目标记录引擎自带的完整规则状态，最多保留 64 个，并受 4 MiB 编码预算约束。检查设置与全部动作前缀，保留逻辑路径、根与配额、历史、行动方、PASS、认输和终局。临时检查点由真实规则回放产生。
- 拓扑复盘在隔离候选上加载完整 `initialTopologyState`，覆盖初态已经包含动作、路径与历史的棋谱。
- 拓扑事件效果保留独立引擎，增量计算各步骤并返回独立副本。地图设置按文档身份复用。导出与本局复盘复用相同设置、动作和棋手身份的成功构建结果。
- `ReplayCodec` 复用刚计算、刚验证的前一步状态承诺，继续执行每一步动作、行动方、效果、事件哈希、文档哈希及终局核验。3 步棋谱导出哈希调用从 12 次降为 8 次。
- 校验与生成新增可选进度、取消信号。界面显示处理阶段及步数，每 8 步让浏览器处理事件。取消后的旧任务不能替换已验证棋谱，允许重试。
- 缺少效果字段的旧文件返回具体事件序号及原因。现有规范将该字段列为验证字段，因此维持拒绝。
- F05 使用引擎提供的 `detailReason` 展示六种具体落点拒绝原因，覆盖中英文。

## 相同输入性能对照

设备为 AMD Ryzen 9 8945HS，Node v22.22.3。输入为本地既有圆柱 11 步棋谱，SHA-256 为 `f974c276a3cb07604cde24bc5186e7fdbc7409a77bc4a847fcb8227e7525aa04`。该文件与玩家原故障的关系待确认。预热后交替运行 5 个样本，完整数据及源码哈希见 `replay-performance.json`。

| 实际路径 | 修复前中位数 ms | 修复后中位数 ms | 修复前最慢 ms | 修复后最慢 ms |
| --- | ---: | ---: | ---: | ---: |
| 完整校验 | 194.75 | 155.61 | 242.48 | 173.97 |
| 导出构建 | 149.22 | 113.64 | 159.41 | 124.30 |
| 依次读取 1–11 步事件效果 | 581.08 | 89.41 | 638.91 | 101.99 |
| 顺序及随机 18 次真实控制器跳步 | 501.03 | 187.18 | 568.62 | 242.29 |

这些测量保留真实规则与控制器调用，Vue 生命周期和绘制使用替身。基线模块取自 `ba666b1b`，依赖使用本次工作区，适用于定位本次模块优化。浏览器、手机、微信宿主和首次资源下载的性能由主控单独验收。

复测命令如下。

```powershell
node web/web前端/tests/measure-replay-feedback-20261112.mjs 'C:\Users\zcz\Downloads\lifeline-topology-replay (1).json' working/docs/verification/player-feedback-20261112/replay-performance.json
node --unhandled-rejections=strict web/web前端/tests/verify-replay-navigation-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-replay-processing-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-replay-ui-processing-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-replay-codec.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-round5-replay-ui.mjs
```

## 微信原生复盘与缓存预算

原生 `createTaskRuntime` 已有完整当前引擎的前缀复用，回退时重新从起点执行。新增回归在修复前确认 24→23 步执行 23 次动作，修复后从第 16 步检查点执行 7 次。继续到下一步执行 1 次。缓存保留最长已验证动作键，检测回退后的分支修改、设置变化、稀疏数组、非 JSON 输入及失败。现有异步请求租约序号继续约束缓存发布。

原生缓存同样每 16 步保存完整状态，最多 64 个，默认 2 MiB 编码预算。预算同时计算当前可复用引擎状态、编译棋盘/视图/定义、设置与动作键以及所有检查点。Web 的 4 MiB 预算计算其额外检查点与设置/动作键。计量定义为完整 JSON 的 UTF-16 字节数，Map 与 Set 展开为完整数组。它描述保留数据的编码体积，JavaScript 对象及运行中的临时分配存在额外开销。

逐次插入立即逐出最早的非零检查点，必要时逐出第 0 步。单检查点超预算时跳过保留，原生当前引擎自身超额时释放整份复用缓存并使用完整重新回放。大历史在克隆前进行字符串体积预检。Web 16 KiB、原生 8 KiB 的实际大 Superko 历史回归验证预算及完整规则结果，当前超大状态也受预算约束。

原生三人 9 盘 32 手合成局面使用固定合法动作生成法。10 次固定跳步交替运行 5 个样本，中位数 175.89→137.93 ms，最慢 185.24→148.00 ms，实际执行动作 133→66。每次返回的状态、正式分数及事件效果均与从初态重新回放逐项比较。收据 `native-replay-performance.json` 包含输入与源码哈希。复测命令如下。

```powershell
node --test --test-timeout=180000 wechat/minigame/tests/replay-checkpoints-feedback.test.mjs wechat/minigame/tests/worker-runtime-cache-r2.test.mjs
node wechat/minigame/tests/measure-replay-checkpoints-feedback.mjs working/docs/verification/player-feedback-20261112/native-replay-performance.json
```

## 已验证范围与剩余项

新增 3 个 Web 回归全部通过。覆盖真实控制器的随机回跳、动态根与配额、PASS、认输与终局、球面/环面/克莱因瓶/圆柱非空完整初态、文档/设置/前缀/本地模式身份变化，以及真实 App.setup 导入取消、重试、旧文件保留、线性事件说明和输出隔离。独立复核还锁定并修复了两种恢复提交失败回滚遗漏 `_lastServerActionIndex` 的旧缺陷。稀疏动作数组及预算回归通过。既有棋谱完整性、拓扑复盘界面、动态根会话与联机恢复回归通过。

原生新增 5 项回归与既有 `worker-runtime-cache-r2` 5 项共 10 项通过，覆盖完整拓扑路径/历史/分数/效果、分支、异常、异步旧完成与编码预算。扩展运行 `verify-hex-replay-session` 遇到既有贡献测试夹具失配，断言期待 `dimensions`，实际由此前的 consent/schema 校验拒绝。该测试与 `validate_contribution.mjs` 本次均无修改，贡献入口范围需由主控另行核验。

玩家原始重现、实际浏览器交互、微信宿主及相关平台适配由主控继续验收。缓存容量 64、间隔 16、Web 4 MiB / 原生 2 MiB 编码预算、每 8 步让出事件循环是本次实现选择。已被容量或体积上限淘汰的前缀会从保留的较早检查点或初态重放，具体延迟取决于动作数与规则计算成本。

## 最终集成跟进

上述初次扩展测试之后，`verify-hex-replay-session` 的贡献 fixture 补入当前 schema 必需的 `context: null`，保留维度拒绝断言并实际通过。最终 Web 功能脚本 107 条和 Mini 全套 747 项均通过，详细首轮失败、测试更新和复跑见 `web-final-validation.json`、`native-final-validation.json`。最后的串行性能数值使用 `replay-performance-final.json` 与 `native-replay-performance-final.json`，本节之前的数值仍对应其原测量。真实浏览器验收与最终来源绑定见 `browser-final.json` 和 `integration-final.json`。
