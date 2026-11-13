# 玩家反馈拓扑与规则核验

## 现场与材料

本轮基于 `ba666b1b` 的干净候选分支 `codex/player-feedback-20261112`。指定主工作区中已有大量源码修改和未跟踪拓扑文件，保留其原状。初始反馈附件缺少逐项对应的棋谱、截图、平台版本和具体落点。以下拓扑反例均为本轮构造的确定性输入。后续从服务器匿名贡献记录取得的 9 步拓扑与 77 步普通棋谱已完成独立导入核验，分别见 `native-topology-import.md` 与 `legacy-replay.md`；具体反馈现场与这些匿名记录的对应关系仍需进一步证据。

## 问题结果

| 编号 | 玩家现象 | 本轮证据与结果 |
| --- | --- | --- |
| F02 | 固定局面卡住、刷新回退后再次卡住 | 独立审查构造真实落子、计分与快照发布后异常，修前留下部分节点、路径或历史。完整事务回滚覆盖这些阶段，四种曲面共 12 例全部可恢复同一完整局面并重试原动作。原始玩家故障前缀仍待提供。 |
| F03 | 绕一圈没有连上、局部意外连接 | 复现接缝角点单向漏连。5 点圆柱底边根点 `(2,0)` 与落点 `(3,0)` 具有两条不同物理路径，v3 从新落点回根仅找到一条。v4 保留两条，九种曲面共 1274 对普通端点的正反路径集合一致。玩家原局仍待棋谱核对。 |
| F04 | 克莱因瓶开局连接、两点成环 | 开局根点建立节点，几何上存在的射线由落子建立逻辑路径。两个不同节点可由两条不同物理路径构成图论闭环。圆柱实战回归验证两节点、两路径、切断一路后另一条保持连根。单个根点沿曲面绕回自身的几何射线遵循已有自环限制。 |
| F05 | 中间线上某点无法落子 | 新增真实判定分支的具体拒绝原因，覆盖已占节点、永久起点保护区、三点限制、无合法连接、非棋盘点与 Superko。合法点枚举、试判和实际提交一致，拒绝后完整状态保持一致。原始中线局面缺少输入。 |
| F06 | 领土突增、边界难解释 | 确定性环面反例产生 `8 → 61`。计分分解为己方覆盖 21、计入空区域 3 与 37，含敌方的 3 点分量排除。用户已决定保留现行计分并补足边界解释，本轮按该决定提供直接来自计分缓存的分解字段。 |

## 根因与最小修复

接缝原始 `endpointTransport` 每个端点记录一个出口方向。内侧接缝点通常由相邻两条接缝提供完整出口，角点存在缺项。确定性圆柱反例中的反向射线到达 `v:4,0` 后返回 `REAL_BOUNDARY`，同时正向射线可以越缝。

诊断按三个可证伪假设推进。第一项是角点出口缺失，预测直接调用射线枚举也会出现单向漏连。第二项是方向搬运错误，预测同一接缝的正反方向搬运不互逆。第三项是物理路径去重错误，预测不同边等价类序列会被压成同一条。最小反例触发第一项，既有接缝方向互逆与两条物理路径测试通过。

`simple-rays-v4` 在每个接缝端点补全朝外的三角网格方向。角点多次越缝时，搜索有限的零距离接缝状态图，按实际物理边等价类确认唯一后继。规范顶点、实际边序列和方向搬运共同决定路径，平行路径保留各自身份。

新预设、编辑草稿和显式新开局采用 v4。v1–v3 的存档与重放继续使用保存的定义。随机生成器 `random-board-v4` 显式固定其历史 movement-v3 定义，九种类别的种子与原 `ba666b1b` 输出哈希一致，用户开始新局时再生成 movement-v4 的新定义哈希。

`playMove` 复用已有 `_captureTopologyState` 和 `_restoreTopologyState`，将落子、历史记录、回合切换、自动跳过、正式计分及结果快照放入同一异常回滚范围。回滚恢复节点、逻辑边、历史、行动方、终局、PASS、认输、回合计数、局面与领土 revision、领土缓存，并向调用方保留原异常。正常规则拒绝沿原判定返回具体原因。

## 具体拒绝原因

`_addNode` 的实际拒绝分支产生 `detailReason`，`_evaluateMove` 和 `playMove` 透传。现有 `reason` 保持 `INVALID_MOVE`，Superko 继续使用已有 `SUPERKO_VIOLATION`。

| detailReason | 含义 |
| --- | --- |
| UNKNOWN_VERTEX | 输入无法对应棋盘规范顶点 |
| OCCUPIED | 点上已有节点 |
| PROTECTION_ZONE | 落点位于敌方永久起点相邻保护区 |
| THREE_POINT_LIMIT | 触发同色三点限制且没有实际切断敌方路径的例外 |
| NO_CONNECTION | 当前方向、阻挡与禁交叉规则下无法建立己方节点连接 |
| DISCONNECTED | 执行后落点无法保留连根结构 |

## 领土分解与闭曲面解释

环面反例使用 `width=8,height=8`，黑根 `(1,1)`、白根 `(2,2)`，动作依次为黑 `(5,1)`、白 PASS、黑 `(1,5)`。正式黑分依次为 `1,8,8,61`，黑路径数依次为 `0,2,2,6`。最后一步增加 13 个己方覆盖点，并将权重为 3 与 37 的两个空区域分量从含敌方的剩余部分隔开，总增量为 53。

球面、环面与克莱因瓶具有各自的粘合映射。克莱因瓶是不可定向、无真实边界、Euler 特征为零的闭曲面。闭曲面没有指定外部区域，当前离散规则逐分量判断敌方覆盖。相同规范点的显示副本共享一份得分身份。正式面积与显示多边形分别核验。

当前克莱因瓶预设将左右缝按 `(0,y) ~ (w,h-y)` 配对，将上下缝按 `(x,0) ~ (x,h)` 配对。左右缝的局部方向搬运含反射，绕过该缝一次会翻转局部朝向。界面的接缝编号及同一规范点副本对应这些粘合关系。

开局继续采用由落子建立显式逻辑路径的规则。单根在闭曲面上已有许多几何闭路，把这些闭路自动解释为对局边需要额外规定有限路径集合及初始计分。当前两节点、两条不同路径已经能够形成闭环，接缝漏路修复覆盖这条实际建立路径的入口。

界面读取现有快照 `territories[player]`，新增 `ownedSampleIds`、`ownedArea`、`nodeCount`、`linePointCount`。现有 `components` 保留 `sampleIds`、`weight`、`counted`、`containsEnemy`、`touchesRealBoundary`。分解满足

```text
area = ownedArea + sum(component.weight where component.counted)
```

规则范围来自快照 `rulesVersion` 和 `boardDefinition.topology.territoryStrategy`，真实边界来自 `topology.realBoundarySampleIds`。字段在同一次正式计分中产生，快照进行深拷贝。旧缓存缺少摘要时从当前规范覆盖恢复摘要，分解与面积不一致的缓存原子拒绝。

## 源码与验证入口

共享改动为 `BoardPaths.js`、`BoardDefinition.js`、`BoardPresets.js`、`BoardEditor.js`、`TopologyGameEngine.js`、`TopologyStartingPoints.js`、`RandomSurfaceBoard.js`。微信 `src/topology/` 中对应七份源码已同步，保留 `PortableUtf8`、`PortableClone`、数组末项兼容和原生资源导入适配。构建工具依据实际依赖生成 manifest 哈希。

```powershell
node web/web前端/tests/verify-topology-seam-continuation-v4.mjs
node web/web前端/tests/verify-topology-move-reasons-v1.mjs
node web/web前端/tests/verify-topology-move-atomicity-feedback.mjs
node web/web前端/tests/verify-topology-territory-breakdown-v1.mjs
node web/web前端/tests/verify-random-surface-version-compat-v4.mjs
node web/web前端/tests/verify-player-feedback-replay-fixtures.mjs
node web/web前端/tests/verify-topology-round4-paths.mjs
node web/web前端/tests/verify-topology-round3-territory.mjs
node --test wechat/minigame/tests/topology-seam-v4.test.mjs
```

紧凑验证收据见 `topology-verification.json`。失败输出、旧生成器种子复核、领土逐步节点与逻辑路径导出保存在 `working/tmp/player-feedback-20261112/topology/`。浏览器实际入口、微信宿主、真机和联机验收由主控集成记录绑定对应候选。

可直接从界面导入的合成棋谱位于同目录 `fixtures/`。`F03-cylinder-corner-simple-rays-v3.json` 与 `F03-cylinder-corner-simple-rays-v4.json` 对照同一落子的一条与两条物理路径。`F06-torus-territory-61-v4.json` 以三条事件复现 61 分及区域分解。上述三份文档均通过完整棋谱校验。

2026-11-13 源码冻结后，独立只读核对的 14 份 Web 与微信拓扑源码均与原专项测试哈希及 `source-manifest-final.json` 一致，连续读取哈希稳定。补充来源绑定记录在 `topology-verification.json` 的 `finalSourceBinding`，原专项测量按发生时间保留，完整产品测试结果见主控的 `integration-final.json`。
