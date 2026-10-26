# 完整 Hard 边 JSON 候选筛查结果

唯一 `opponent-edge-json-hard-v1-r1` 于北京时间 2026-10-24 完整结束，状态为 **NO_GAIN_GATE_CLOSED**。32 次请求、16 对全部完成，但完整根比较总数为 **18 → 18**，零比较请求为 **12/16 → 12/16**。未达到事前的严格增加且至少 1.05 倍门槛；候选不接入产品，不重跑、换顺序择优或调整门槛。

正确性与响应包络子项通过不能合并成整体通过。退出码 1 对应预定收益门失败，外层没有超时、终止请求或运行异常。本 run 首尾 v7 产品及全部绑定源码保持不变；归档期间的另一聊天规则变动另记于下文。没有新训练、轨迹生成、棋力对战、浏览器测试或发布。

## 范围和事前约束

复用 8 个既有原生 V3 size15 快照，p3–6 各 turn96/128；每格两对，AB/BA 各一次，全局各 8 对，无外部预热、重试或额外游戏。每请求仍为 650ms、horizons `[12,24]`、threshold `.02`、全部根动作、PASS、既有 fallback 和 v7 立即独赢保护。完整比较不包含每层首个 anchor。

30 来源 manifest 绑定当前 HardRuntime 的 10 模块及 AIStateProtocol、实际 policy JSON 和其他证据。隔离生成两侧各 11 模块，双方导入统一为同侧无 query basename；仅 Engine/Search 算法不同，其他 9 模块相同。未调用公开产品 builder，未复用旧 generated runtime。候选对自定义 grid.get/cells 副作用的通用等价限制仍保留，本次只验证当前 Hard 的原生私有状态路径。

## 结果

下表左侧为基线、右侧为候选；耗时只包围实际 `getTopMoves`，不含恢复、构造和独立验证，也不是浏览器端到端延迟。

| 指标 | 基线 | 候选 |
| --- | ---: | ---: |
| 完成请求 | 16 | 16 |
| 累计完整根比较 | 18 | 18 |
| 零比较请求 | 12 | 12 |
| 完成 anchor | 4 | 4 |
| 完整阶段 | 2 | 1 |
| 完整 fallback 排名 | 16 | 16 |
| 仅返回 fallback | 12 | 12 |
| 仅发布 anchor | 0 | 0 |
| 模拟动作 | 381 | 377 |
| policy 候选 | 8443 | 8431 |
| 请求中位数 ms | 651.1459 | 651.02785 |
| 请求最大值 ms | 652.8455 | 654.6046 |

全部完整比较来自 p3。p4、p5、p6 每侧各 4/4 请求零比较、没有完成 anchor。所有 32 请求均在本次事前 1000ms 上界内，整体及各人数中位数满足响应包络；这不是普遍秒内或速度提升证明。

| 人数 | 比较数 基线→候选 | 零比较数 基线→候选 | 中位数 ms 基线→候选 |
| --- | ---: | ---: | ---: |
| 3 | 18→18 | 0→0 | 651.1459→650.8733 |
| 4 | 0→0 | 4→4 | 651.40755→651.02785 |
| 5 | 0→0 | 4→4 | 650.7469→652.27105 |
| 6 | 0→0 | 4→4 | 651.4378→652.0332 |

全部 8 格如下，每侧每格 2 请求。双零比值为 null，不是 1 倍收益。

| 格 | 比较 基线→候选 | 候选/基线 | 零比较 基线→候选 | 中位数 ms 基线→候选 |
| --- | ---: | ---: | ---: | ---: |
| p3-t96 | 8→7 | 0.875 | 0→0 | 651.01825→650.8733 |
| p3-t128 | 10→11 | 1.1 | 0→0 | 651.5818→651.97705 |
| p4-t96 | 0→0 | null | 2→2 | 651.9725→650.69415 |
| p4-t128 | 0→0 | null | 2→2 | 651.40755→651.96715 |
| p5-t96 | 0→0 | null | 2→2 | 651.5468→653.3028 |
| p5-t128 | 0→0 | null | 2→2 | 650.5653→651.6113 |
| p6-t96 | 0→0 | null | 2→2 | 650.4789→651.95885 |
| p6-t128 | 0→0 | null | 2→2 | 652.4474→652.0332 |

全部 16 对，AB=基线先执行，BA=候选先执行。进度相同才比较完整输出，条件不依赖选择的落点或分数。

| pair | 格 | 顺序 | 比较 基线→候选 | 耗时 ms 基线→候选 | 进度相同 |
| --- | --- | --- | ---: | ---: | --- |
| 0 | p3-t96 | AB | 4→3 | 651.1686→650.8748 | 否 |
| 1 | p3-t128 | BA | 5→6 | 651.1232→653.0966 | 否 |
| 2 | p4-t96 | AB | 0→0 | 652.8455→651.0769 | 是 |
| 3 | p4-t128 | BA | 0→0 | 651.4069→652.9555 | 是 |
| 4 | p5-t96 | AB | 0→0 | 650.7345→652.0010 | 是 |
| 5 | p5-t128 | BA | 0→0 | 650.3713→650.6815 | 是 |
| 6 | p6-t96 | AB | 0→0 | 650.6308→653.5975 | 是 |
| 7 | p6-t128 | BA | 0→0 | 652.6500→650.5054 | 是 |
| 8 | p3-t96 | BA | 4→4 | 650.8679→650.8718 | 是 |
| 9 | p3-t128 | AB | 5→5 | 652.0404→650.8575 | 是 |
| 10 | p4-t96 | BA | 0→0 | 651.0995→650.3114 | 是 |
| 11 | p4-t128 | AB | 0→0 | 651.4082→650.9788 | 是 |
| 12 | p5-t96 | BA | 0→0 | 652.3591→654.6046 | 是 |
| 13 | p5-t128 | AB | 0→0 | 650.7593→652.5411 | 是 |
| 14 | p6-t96 | BA | 0→0 | 650.3270→650.3202 | 是 |
| 15 | p6-t128 | AB | 0→0 | 652.2448→653.5610 | 是 |

AB 分组比较总数 9→8，BA 分组 9→10；每组零比较均为 6→6。没有基线正比较而候选零比较的 pair。p3 首轮的 -1/+1 完全抵消，反序第二轮均相同；小样本没有分离顺序、JIT、GC 或调度影响，不能确定归因或只报有利子格。

## 正确性和进度含义

32 请求的完整调用方状态、引用和描述符保持，输出坐标/分数/唯一性通过基线原生规则和 Superko 检查。PASS 按 live-state skipTurn 契约判断，本次没有额外执行 PASS。16 对完整 fallback 排名一致，14 对同进度完整输出一致；另外两对按事前条件不声称完整输出等价。所有 16 对第一落点也相同，这不是棋力证明。

p3-t96 的基线两次及候选反序一次完成 12 步层的 5/5 roots，随后进入 24 步层但未完成该层 anchor，实际发布仍是 12 步结果。候选首轮仅完成 12 步层 4/5 roots。p3-t128 均未完成整个 12 步层，首次基线/候选为 6/12 与 7/12 roots，第二轮均为 6/12。累计比较不能冒充最新发布层覆盖或更深结论。

p4–6 合计 24 请求全部完成 fallback 并复用完整根排序，完整 moves 均等于各自 fullRanking 前 5 项。它们进入首个 12 步响应阶段，但只完成 2–5 个模拟动作，evaluatedRoots/anchor/evaluatedLeaves/canonicalScoreCalls 均为 0；timedOut 与 partialRootDiscarded 均为 true，fallback 没有超时。首根续弈未完成，尚未轮到挑战者比较。

现有 fallback、根准备分段之外的时间没有更细的独立计时。动作数和候选计数不能判定哈希、特征、连通性、原生提交或自动跳过谁是热点。此前局部枚举中位 ratio1.080323 没有转化成本轮完整 Hard 的可采纳收益。历史 18/24 大盘零比较来自另一实验，不与本轮每侧 12/16 混作同一分母。

后续只可先静态设计一个能较早完成同口径比较、再加深的独立算法候选，保留 fallback 和已验证立即独赢保护。较短视野属于算法变化，不能称为等价优化或保证棋力不降；需另立协议、有限正确性/收益与棋力验证。本结果不授权直接改产品预算、候选、深度或重跑旧候选，也未启动新算法实验。若坚持 `[12,24]` 全语义，现有证据不足以指定下一个等价热点优化。

## 生命周期与协调

唯一命令（仅作历史记录，不再执行）：

```powershell
& 'C:/Users/zcz/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe' -NoProfile -File 'web/tools/experiments/run-opponent-edge-json-hard-v1.ps1'
```

UTC 开始 `2026-10-23T16:01:05.5485782Z`。父进程保留 Node PID23104、创建 FILETIME `134372448679005915` 的精确句柄，观察 exit1 于 +27236.121ms，reaped=true。无 timeout、STOP/PAUSE、kill、cleanup error；全部来源首尾一致。

子报告准备 +24682.4371ms，stdout 写报告后观测 +24696.2598ms；inner45s 不变。父收据准备 +27569.5975ms，另收据记录原收据写入/flush/关闭后 +27595.7451ms；这是同父时钟观测，不是新增独立 logger。父 stdout closedMs=27617.522、工具壳 elapsed=28327.0459ms 仅为 root 转录，不能替代独立 retained-child 退出证据。outer48s/held-exit49.5s/完整关闭50s 均未延长。退出码1保留收益失败，限内关闭不转为 PASS。

执行前权重聊天给出新窗口确认；领土聊天两次完成空回复，没有新肯定确认。根协调者在已有用户授权、窗口公告、该聊天 idle/近期无计算或改源工具、30来源一致和独立冲突扫描的依据下执行；不声称双方都新确认。双方已收到本次结果及释放消息，不重复发送。事后快照只见旧 static server41680，保留未停；快照不是连续进程跟踪。

本短固定验证不满足或替代长任务恢复准入。真实 teacher cost、续局和训练仍为 0，V1–V4d 旧监督尝试保持关闭，不自动开 V4e。

## 归档时的后续源码变动

独立 record-only 审计首次成功生成 `opponent-edge-json-hard-v1-r1-audit.json`，其结尾复核已读来源一致。随后审计 `--check` 因 live GameEngine 与冻结来源不同而拒绝；没有覆盖原 PASS 收据，也没有修改旧 expected。PASS_RECORD_AUDIT 仅指首次审计的证据一致，不代表 AI 收益通过或当前再次复查通过。

根协调者后续读到 GameEngine SHA256 `3b70b69c4c480117a4952b06c279054ec535268b4293b04b4d63f960ac4b0fca`，文件 mtime 为 UTC `2026-10-23T16:14:05.3519936Z`；原 audit mtime 为 `16:14:02.7563005Z`。mtime 是文件观察，不是独立执行时钟。原实验仍绑定 `3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627`。只读聊天证据表明，窗口释放后「核对小程序领土计算」接到用户新的洞/空腔/开链计分要求并编辑规则代码；这不是本轮性能候选的改动。

AIEngine/Search/HardRollout/OnlineApp/v7 bundle 在该次末核仍匹配；独立补核为其余29/30来源、22生成模块及10个审计证据文件原字节一致。本报告不回退或归档另一聊天的源变；v7 bundle 内仍是旧 GameEngine，不能把旧 AI 验证转为新规则的证明。后续须先协调最终规则语义与稳定 hash，再为新工作重新绑定，不复跑旧实验。两次审计的原始结果及源漂移边界另见 `opponent-edge-json-hard-v1-r1-audit-readback-drift.json`。

首次独审重算48行journal、32请求、16 pair、16完整fallback、14同进度输出、30来源/32父绑定/22生成模块及全部门。审计只读已有JSON并复现生成源字符串，唯一非builtin导入为冻结的data-only patch generator；0游戏模块导入、0 AI请求。静态复核另核了报告数值和时钟边界。

审计检查命令为 `& 'C:/Program Files/nodejs/node.exe' web/tools/experiments/audit-opponent-edge-json-hard-v1-r1.mjs --check`，只用于记录审计。后续这次检查已因GameEngine漂移输出AssertionError，Node本身退出码未单独保留；同一PowerShell命令后面的metadata读取成功使工具壳exit0，不能冒称检查通过。此刻不再重复该已知拒绝的检查，不修改旧hash使其通过。

## 证据与归档范围

以下 SHA256 绑定原字节：

| 文件/对象 | SHA256 |
| --- | --- |
| protocol | `31b7b38d6991c1c504bcdf0401bf071e18b3132941d521ce759c109a41b42f76` |
| manifest（30来源） | `3663e1dc9a6d347b66010a15a1f7b6e353f6c03c93c4f0ab7ab1648e80a2e5d7` |
| checker | `c672de681f8decaedb89de0123ef17233bc25ba0615e1c51d1fe02063e12b07d` |
| parent | `ef097564c8cc259ae490c61ad0e5e2e0bb1c9095a22a537110bc343d711a3387` |
| static review | `a61affb3d60947d917eef0ee8b536a3a17dfe19c81708e7f0baea42db43dee9b` |
| r1.json（141948B） | `737c03ae61da2b992616211aa0bfc79bfce9ba46768df6a39cb2fb9a87ef4cdc` |
| r1-outer.json（13522B） | `ac0a2c07be73559257cde97cd4559841a6055f74d177fc818da343facc7f7b9f` |
| r1-outer-write-observation.json（482B） | `c8d7bf871116f205452ebd8d7b25020a88c4b9b0eb997896f86ac7ad2290807e` |
| r1-execution-observation.json（4018B） | `ae2d46610b4564df2357a17b0a761ad6a99caada5e44ae06b45b5b9839216c80` |
| r1-audit.json（31840B） | `1a9ca2f5b30f436da6020399e52f46aff7525706509ee020e97b898bdfaf8e76` |
| audit-opponent-edge-json-hard-v1-r1.mjs（33074B） | `6e06c0a3efbed090c6e90a9c9a981dd3ec0aaecad84fb4eb3b1054fb2d30ad9b` |
| r1-audit-readback-drift.json（4554B） | `fbb572892ca6e87bf639870f2592e1744364798acac89c4e1603c03a9573ffc4` |
| local requests.ndjson（392681B，48行） | `3d3e1cddbcbfdf707da3fc32cb33da8c3b26daee53e0ed1f7d118f572bdae904` |
| local stdout.txt（3852B） | `3fa2f9f567366279e6573c872886243b9de6d327190278cf7b96b1faa0623395` |
| local stderr.txt（0B） | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |

紧凑 summary、outer、两类 observation、独立记录审计和本报告纳入版本控制；48行完整 journal、22生成模块和日志保留 `local_artifacts/multiplayer-20261023/opponent-edge-json-hard-v1-r1/`，不提交。冻结准备/源码不改。产品仍为 `hard-application-build-v7-terminal-win`，bundle238859B/SHA `b9a05c8d0e1a4dd85a5e72141f20ec2d71e3f2e84beee074052d3928243da8c1`，tag `20261023-hardbundle6-terminal-win`。不推送、不部署。
