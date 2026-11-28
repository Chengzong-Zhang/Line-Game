# Metrics loop V2 首轮结果：正确性通过，吞吐门未通过

结论：**不采纳该候选进入产品，关闭本次 metrics 循环优化方向。**
三阶段依照原协议顺序完成；唯一性能尝试的 28 对结果完整，但总体门失败。
不更改门槛，不挑选人数采纳，不重测相同实现替换结果。此结论不改变旧训练、
GNN 候选、DenseMetrics 或其他性能实验的失败与证据。

## 来源与范围

- 算法：`exact-local-metrics-loop-v2`，保持 `_getState`、物理邻接、精确 Map 键、
  frontier/reach 定义及 16 特征公式；每次调用分配独立数组，无跨局面缓存或剪枝。
- V2 是独立源码绑定，适配当前 `territory-v2`/`territory-v3` 基线。V1 的首次语法错误、
  第二次源漂移拒绝均发生在用例前，原件与失败记录保留。
- manifest：`web/tools/experiments/metrics-loop-v2.manifest.json`，SHA-256
  `61d64985d7309fb19eb46a2c055e3d885f403b5fbf53e517096fc6f634254a43`。
  绑定 26 个源/协议/资产文件；原始 V2 fixture 另由固定 SHA 绑定。
- 原引擎：GameEngine `3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627`；
  AIEngine `fb77385d1676d1e32da704aa1cd81858986d1f34e2d1c74d08d42b32109b7359`。
- Search/Hard 仅派生 metrics body 与 imports；各规则的评分、预算、访问顺序和 tie 规则未改。
  V1 与 V2 特征文本的原始哈希差异来自换行；规范化换行后的文本相同，V2 派生保留其当前原件字节。

## 三阶段结果

| 阶段 | 实际覆盖 | 结果 | 内部 / 外部耗时 | 进程退出码 |
| --- | --- | --- | --- | --- |
| V3 原生 fixture | 3–6 人各 128 动作，共 512；捕获 12 个晚局快照 | PASS | 2.571 / 2.779 秒 | 0 |
| 双规则正确性 | 75 用例、3166 个完整特征向量、100 次 Hard 比较、8 个终局比较 | PASS | 10.452 / 10.843 秒 | 0 |
| 完整枚举配对 | 4 个 V3 size15/turn128 状态，每人数 7 对，共 28 对 | REJECTED_BY_PREDECLARED_GATE | 4.779 / 5.256 秒 | 1 |

全部阶段的源码保持、worker 终止和外层回收记录均通过。性能阶段的 exit 1 表示
预先规定的速度门拒绝，不是超时、状态不一致或只完成了部分配对。

正确性覆盖原 V2 及原生回放的 V3 共 24 个晚局，未知状态、退赛物理占位、frontier
去重、Superko、三处异常恢复、三人 linear/v4 及四至六人 linear 的固定工作搜索。
终局使用实际 PASS 根进入原生面积评分，并核对 V3 胜者、V2 平局、退赛与 dirty cache 恢复。
V3 fixture 从新原生引擎合法执行旧动作得到；它不是新策略生成的数据或跨规则棋力实验。

## 唯一性能门

比值定义为每一对的 `baselineMs / candidateMs`，然后取配对比值的中位数，
不是两组独立耗时中位数的比。首次枚举耗时保留，但不混入随后七对的速度门。

| 人数 | 7 对 ratio 中位数 | 候选更快的配对数 | 每人数 ratio ≥ 1/1.05 |
| --- | ---: | ---: | --- |
| 3 | 0.978786 | 3 / 7 | PASS |
| 4 | 1.034451 | 5 / 7 | PASS |
| 5 | 1.045387 | 5 / 7 | PASS |
| 6 | 1.001982 | 4 / 7 | PASS |

4–6 人全部 21 个 ratio 的中位数为 **1.0319996398464875 < 1.05**，总体门 FAIL。
每人数允许回退范围通过并不能替代总体加速门。此次测量仅对应这些固定状态的完整
策略候选枚举，不是整个 Hard 请求、浏览器延迟、模型棋力或普遍一秒响应保证。

## 收据与复现入口

以下文件位于本目录，所有原始逐例输出仍留在对应 `local_artifacts` 目录。

| 收据 | SHA-256 |
| --- | --- |
| `metrics-loop-v3-fixtures-v2-r1.json` | `759cae5fd80ec0fba3224b5924aa586d77c4c44c4fc7fe98942733b7d8703d53` |
| `metrics-loop-correctness-v2-r1.json` | `8232d7772d9def8d833704491203f2043341889cb7bedbb600bef972f3efd9ba` |
| `metrics-loop-throughput-v2-r1.json` | `fa4dfcf627f7f55f453433e449e8dd181359dd81fd4ecfe34e0eab84d1e7ec3c` |

精确命令、输入、预算和失败停止规则见冻结 `metrics-loop-v2-verification-protocol.md`；
每阶段同名 `-outer.json` 记录实际参数、启动时间、外限、退出码及回收。
manifest 创建时的验证标记保持原样；实际正确性结论来自新收据，不回写冻结 manifest。

## 应用修复与后续边界

另行完成的双规则应用包修复已有 `hard-dual-rules-node-r3.json` 和
`hard-dual-rules-browser-r3.json`：40 配置、18 次非零候选请求、8 个终局计分场景，
以及 5 次小盘真实浏览器 Worker 请求通过其限定检查。该包没有引入本 metrics 候选。

终极 AI 的旧规则 32 局仍为 COMPLETE/棋力门 FAIL，未启用。后续改进需要新问题、
新算法或新的 V3 数据证据；不重开失败 GNN/metrics 的同码试验。本轮未提交、推送或部署。
