# 小游戏核心整合验证 — 2026-10-22

状态：`PASS_NEW_CORE_DIFFERENTIAL_WITH_3_EXISTING_R4_TEST_FAILURES`。

已将本轮 Web 引擎的整数索引、精确泛洪计数和单次 BFS 复用合并到小游戏专用核心，保留其原有的精确路径包络/周长剪枝，以及此前已经存在的多人攻击后重连修复。改动通过三方合并获得，写入前检查原文件和候选文件两个 SHA-256，未用 Web 整文件覆盖小游戏内核。

- 小游戏原核心：`9d88e2716134355b1388a98f9a36679e3f68f370c6cb00e4501d4cf8cdf3758e`
- 小游戏整合核心：`36a29ec9aea590cf790fae6f8e36d486ff90574e5e1a4bbaa54a543661fde06b`
- 修改文件：`C:/Users/zcz/.codex/worktrees/wechat-minigame/line game/web/web前端/GameEngine.js`

## 新改动差分

`verify.mjs` 复用已经冻结的 Web 差分验证器，只替换测试引擎、小游戏原核心、导入路径及独立输出目录，不修改原验证逻辑。原验证器、包装器及适配后的代码都有哈希绑定，旧 `engine/` 证据未被覆盖。

与小游戏自己的原核心逐项一致：22 种几何、19,624 个坐标、1,408 个随机墙集合、316 局面、1,250 份有序领土结果、101 次攻击、94 次清除、20 个终局。还覆盖历史同 revision 修改、完整状态哈希、异常回滚、覆盖集合快照及缓存跨局面失效。

```powershell
node docs/verification/parallel-performance-20261022/minigame-core/verify.mjs --verify --minigame-root 'C:/Users/zcz/.codex/worktrees/wechat-minigame/line game'
```

## 构建与整合回归

小游戏构建成功，状态为 `BUILT_NOT_WECHAT_VERIFIED`。生成主程序和 Worker 后，核对实际产物哈希、构建清单中的引擎/绘制/调度/会话源码哈希；均与当前文件一致。

在小游戏目录执行 `node wechat/minigame/tools/build.mjs`，再串行运行 `receipt.json` 中列明的十个相关测试文件，共 **56 项：53 项通过，3 项失败**。通过项覆盖常驻 Worker、队列调度、复制消息传输、六角界面、规则/历史、生产程序与 Worker、悔棋/本地功能、复盘设置以及多人重连。

三个失败都来自 `multiplayer-rules-codec.test.mjs` 对旧冻结 r4 的预期比较，不能报告为全部通过：

1. `3p-5-black-moves` 第 6 步的 `stateHash`、`snapshotHash` 与 r4 不同，比分字段相同。
2. 相同棋谱的 `finalEventHash`、`finalStateHash`、`canonicalDocumentHash` 不同。
3. 本地存档恢复后的状态哈希与 r4 不同。

为区分是否是本轮回归，`verify-baseline-r4.mjs` 重新运行**原封不动的测试和冻结 fixture**，仅让两个构建实例加载本轮开始前的 `9d88…` 引擎。记录确认两次加载都注入该原核心，结果为 8 项中 5 过、3 失败；失败名称及完整 expected/actual 断言内容与整合版逐字相同。因此分类为 **`BASELINE_ALREADY_FAILING`**，并非本轮性能改动新增失败。没有修改冻结 r4 数据、放宽断言或回退已有规则修复。

```powershell
node docs/verification/parallel-performance-20261022/minigame-core/verify-baseline-r4.mjs --minigame-root 'C:/Users/zcz/.codex/worktrees/wechat-minigame/line game'
```

该命令验证“基线本来就有相同失败”，其包装器返回 0；被运行的原 r4 测试仍返回 1。详见 `baseline-r4-failures.json`，原始输出留在主仓 `local_artifacts/parallel-performance-20261022/minigame-core-merge/`。

## 证据范围

本阶段不做性能计时；小游戏渲染子任务原有性能证据仍绑定其当时的 `9d88…` 核心，保持原样。当前收据证明新增精确实现差分通过、构建成功，以及整合测试的 53 通过/3 既有失败边界。它不能替代微信开发者工具、真机帧耗时、账号/网络或发布验收。本阶段未提交、推送、上传或部署。
