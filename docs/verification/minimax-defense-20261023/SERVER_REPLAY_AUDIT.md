# 服务器 Minimax 棋谱审计补充（2026-10-23）

状态：`PASS_SERVER_SNAPSHOT_AND_REPLAY_VALIDATION`；首次防守候选对关键服务器局面的验证为 `FAILED_TACTICAL_IMPROVEMENT`。本文件只追加已完成的服务器读取、完整回放和既有局面对照证据，不包含后续候选的验收结论。`RESULTS.md` 与 `receipt.json` 保留首次本地交付时的原样记录，其“尚未读取服务器”描述属于当时状态。

## 数据范围与归因

读取快照时间为北京时间 **2026-10-23 12:39:09**。库内记录覆盖 **2026-10-13 13:21:36 至 2026-10-23 11:43:25**；截止时间指服务器接收记录的时间，不是本次读取完成时间。

| 范围 | 已验证数量及分组 |
| --- | --- |
| 整个匿名棋谱库 | 26 局；双人 25 局、三人 1 局；全部 `territory-v2`；损坏或身份字段拒绝记录 0 |
| 声明含 Minimax 的双人记录 | 2 局；边长 5、12 各 1 局；人类对 Minimax、Minimax 对 Minimax 各 1 局 |
| 稳定配置的人机记录 | 1 局；边长 12；人类黑方对 Minimax 深度 4 白方；AI 0 胜、0 平、1 负 |
| 稳定人机局终局 | 36 个动作，其中 35 次落子；自然结束；离散面积 **人类 41、Minimax 15** |
| 混合配置记录 | 边长 5，声明双方深度 3，`mixedProfiles=true`，终局面积 8:6；保留记录，排除固定 Minimax 的胜负及逐手归因 |

稳定人机局没有混合配置、提示启用、计时启用、短局、认输或已知 QA 排除标签。配置均为客户端声明；“稳定”表示未记录配置切换，不等于已证明每步由某一源码版本生成。完整 26 局的棋盘尺寸和角色分布未被此次筛选导出，表中尺寸和角色分组只适用于选出的 2 局。

读取使用 SQLite `mode=ro`、`query_only=ON` 和 `BEGIN / SELECT / ROLLBACK` 固定快照，不访问账号库、不写服务器文件或数据库。原始棋谱、完整轨迹和局部坐标留在忽略的 `local_artifacts`；本补充不包含原始局 ID 或玩家身份。

## 完整回放与断联证据

两局分别完成 **10/10、36/36** 个动作的回放。标准棋谱验证均通过，初始状态哈希、动作合法性、行动方、每步前后规则状态哈希及回合计数全部一致；最终状态、完整终局摘要、面积及赢家一致，状态不匹配数均为 0。

稳定人机局共 17 次可按声明归因的 Minimax 落子。人类随后发生 **8 次切断，累计造成白方损失 10 个节点、29 个覆盖点**。覆盖点包含节点和线点，因此这两个损失数不能相加。该统计由回放前后盘面重算，不把棋谱的 `capturedPoints` 长度误称为节点数；它描述这一个已发生的对局，不代表 8 次独立试验。

| Minimax 决策动作序号 | 实际随后损失：节点 / 覆盖 | 同步检查的合法替代落点数 | 一步切断诊断 |
| --- | ---: | ---: | --- |
| 14 | 2 / 6 | 22 | 存在不立即吃敌节点的替代动作，其下一刀最坏丢节点为 0、最坏丢覆盖为 4；原动作也没有立即吃敌节点补偿 |
| 20 | 1 / 3 | 21 | 存在同样无立即吃敌节点补偿的替代动作，其下一刀最坏丢节点为 0、最坏丢覆盖为 1 |
| 34 | 3 / 5 | 6 | 全部合法落点中未找到能把下一刀最坏丢节点降到 3 以下的替代动作；这项一步切断判据下已无法避免该级别损失 |

序号表示棋谱事件编号，并非完整对局轮次。第 34 手结论仅覆盖当时所有合法落点及下一次合法切断，不宣称已证明全局必败或枚举全部后续变化。第 14、20 手的更安全替代说明此前已有可改善的暴露；单步风险较小也不等于长期收益必然更高。

## 首次候选在服务器局面上的失败记录

本节的“旧版”是本任务冻结的本地基线 `6738fe3a…`；“首次候选”是先前 `receipt.json` 记录的 `fb77385d…`。它们都不是已证明的历史服务器 AI 版本。对照使用同一冻结规则引擎、明确的 `territory-v2` 局面、相同深度与 20 候选上限，先验证完整前缀再调用搜索。

首次候选参数为：节点 30、覆盖 4、可达空间 4、攻击机会 4；下一击风险扣分为丢节点 24、丢覆盖 3。它在构造局面回归通过后，仍未通过服务器关键局面的改善检查：

| 局面 / 深度 | 旧版首选下一刀最坏损失：节点 / 覆盖 | 首次候选首选下一刀最坏损失：节点 / 覆盖 | 结论 |
| --- | ---: | ---: | --- |
| 第 14 手前 / 2 | 0 / 4 | 2 / 6 | 首次候选更差；双方立即吃敌节点均为 0 |
| 第 14 手前 / 3 | 0 / 4 | 2 / 6 | 同一失败仍存在；双方立即吃敌节点均为 0 |
| 第 20 手前 / 2 | 1 / 5 | 1 / 5 | 未改善；双方立即吃敌节点均为 0 |
| 第 14 手前 / 4 | 超时 | 超时 | 旧版与首次候选均超过每模型 15 秒墙钟上限，未得到完成的首选动作 |

第 14 手深度 2 的搜索实测约为旧版 0.94 秒、首次候选 1.20 秒；深度 3 约为 2.83 秒、4.94 秒。这些是单局面时序，不是浏览器响应保证。已完成的对照确认源状态保持；深度 4 的 worker 被终止，收据明确将状态保持记为未观察，不能把超时当作完成的棋力或状态验证。

因此，首次“降进攻、降可达空间、补防守风险”的参数不能凭构造局面通过而视作服务器问题已修好。后续修改需另记来源与验证；本文件不把后续候选结果回填到这些失败收据。

## 来源、配置与可复现入口

服务器记录的 `engine_sources` 包含 GameEngine、ReplayCodec、ResearchAI，但缺少历史 `AIEngine.js` 哈希。两局记录的这三项源码哈希也均不同于本次回放时源码。完整状态回放相容已经验证，但不能据此反推历史启发式权重、候选顺序或精确生成程序。

下列 SHA-256 绑定此次采用的既有证据及执行源码；当前工作区后续变化不应覆盖这些身份：

| 对象 | SHA-256 |
| --- | --- |
| 匿名服务器导出 | `73a57d00a8b4bbee164635bb7fb089e7821cda9f91189acff9354cca7d93f966` |
| 紧凑服务器聚合 | `40bb493d7fef933ca7772d4ecdabafe096a80fa33b0dc28dcaeafd9501bbcb05` |
| 完整回放及切断诊断收据 | `b3e4278524651c049382afaca9c0ceb9383b017a56ed980df72bac2e80c8148e` |
| 已完成首选的独立战术指标收据 | `633b13625ead57f8ab15e19d93aa00656398caae11999588490c97bf028576e4` |
| 本地旧版 AIEngine | `6738fe3a98a616dfd6c060636f5d2684fd49ebc561c95a96247db28c7170ccc3` |
| 首次候选 AIEngine | `fb77385d1676d1e32da704aa1cd81858986d1f34e2d1c74d08d42b32109b7359` |
| 回放时 GameEngine | `3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627` |
| 回放时 ReplayCodec | `b294ddb3b4826ebdee044490ae9e9c1e8ce1d7e8411e8072df0c93c070f2aa00` |
| 对照时 StartingPoints | `7b09547988a75cbccda06fbd554af8aaa18957f9b3029d772106894e4921894d` |
| 只读导出脚本 | `ef95b54884a0e9cf2e3d6d1c05bf458733ba821f208d7e0af340323acd353799` |
| 完整回放诊断工具 | `405c3acb928e7b3cff11e18a27c3cf65e027859b401f791925299bb7060f6690` |
| 单局面对照工具 | `d60a436c659a5a3c7c8496ca6fe961e3af41dfb9f2b0625c7e8b4b13072a786f` |
| 独立战术指标工具 | `bee2688fb367353a178b7d4bdd6527af7aed7d558ed615fdda5b02dbb439b5ac` |

对照收据的 `requestKey` 是对完整请求配置、工具身份、模型标签和全部源码哈希的联合 SHA-256，不是独立随机种子。首次候选第 14 手深度 2 / 3 / 4 的绑定值分别为：

- `b4e6c80cacec35766393e044d78e4b62e1d633ac9555630de5e49a5c5b7dc23a`
- `32376fd6ec641cfca93cab08bd3ac154fac6473e2d4834414b1dd68c8b109d75`
- `efc38e75da0455f67125073f295ff5f9ecae6b28be0449473acb21e89eb3497f`

完整请求均记录匿名导出行号 2、`topN=5`、每模型 `timeoutMs=15000`、相应深度及源文件身份。首次候选第 20 手深度 2 的请求绑定为 `3e89d1ed0ece420c2bbc06ca87470769593f08a2138f9411f0dc7015008b974f`。

以下为与既有收据一致的精确工具入口和参数，工作目录均为仓库根目录。编写本补充时只读取既有结果，没有重新连接服务器、重跑搜索或修改产品代码。比较工具的 `--new-ai` 默认指向当时工作区 AIEngine；重现历史结果必须先核对上表源码哈希，直接对已修改工作区重跑属于新候选实验。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\coding\py\line game\local_artifacts\minimax-defense-20261023\server-read\login_readonly.ps1"
python local_artifacts/minimax-defense-20261023/server-analysis/analyze_snapshot.py
node web/tools/analyze-minimax-replay-defense.mjs local_artifacts/minimax-defense-20261023/server-read/server-minimax-20261023-123848-081.json local_artifacts/minimax-defense-20261023/audit/server-replay-defense.json
node local_artifacts/minimax-defense-20261023/server-analysis/compare-position.mjs --export local_artifacts/minimax-defense-20261023/server-read/server-minimax-20261023-123848-081.json --case 2 --before-seq 14 --depth 2 --models old,new --timeout-ms 15000 --top-n 5
node local_artifacts/minimax-defense-20261023/server-analysis/compare-position.mjs --export local_artifacts/minimax-defense-20261023/server-read/server-minimax-20261023-123848-081.json --case 2 --before-seq 14 --depth 3 --models old,new --timeout-ms 15000 --top-n 5
node local_artifacts/minimax-defense-20261023/server-analysis/compare-position.mjs --export local_artifacts/minimax-defense-20261023/server-read/server-minimax-20261023-123848-081.json --case 2 --before-seq 14 --depth 4 --models old,new --timeout-ms 15000 --top-n 5
node local_artifacts/minimax-defense-20261023/server-analysis/compare-position.mjs --export local_artifacts/minimax-defense-20261023/server-read/server-minimax-20261023-123848-081.json --case 2 --before-seq 20 --depth 2 --models old,new --timeout-ms 15000 --top-n 5
node local_artifacts/minimax-defense-20261023/audit/evaluate-completed-comparisons.mjs
```

既有本地证据位于 `local_artifacts/minimax-defense-20261023/server-read/`、`server-analysis/` 与 `audit/`。其中完整回放工具和战术指标工具会写入指定结果路径，后续重跑应使用新文件名或新目录，保留本次结果。单局面对照已有相同请求收据（含超时）时直接复用，不自动重试。一个稳定人机样本及这些局部检查，均不足以证明普遍胜率、最终候选提升、浏览器时延或生产发布完成。
