# 隔离 relation-policy g11 对局适配（待验证）

状态：源码及回归设计，**尚未执行**。该 profile 只供离线 arena 使用，不接入普通产品、训练或模型晋级；候选拟合完成、合法预测或某一局胜负都不是棋力提升证明。旧 v1–v4 配置和结果不修改。现有 runner 文件增量扩展，因源码变化，新运行产生新的 source identity；历史任务若需按原身份恢复，应使用当时冻结的源码环境，不能改写原收据。

## 路径和边界

新增 schema `lifeline-baseline-arena-v5-relation` 沿用 v4 的 g11、双人 triangle、territory-v3、classic 及 `duel-first-unprotected-v1`，继承原生开局重放、双方换座/指定赛程、逐动作原子 checkpoint、互斥锁和 PAUSE/STOP。未训练数据尚不足以产生候选时，不创建候选配置、不运行正式对局。该 schema 至少包含一个 `relation-policy-g11-v1` profile，且 profile 的 `timeLimitMs` 必须等于 arena 的 `timeoutMs`，避免两套超时语义不一致；其余支持的对照沿用 v4 Worker 路径。v5 禁止通用 fixture 直接替代模型动作。

profile 明确指定绝对路径 `candidatePath`、`fitReceiptPath`、`datasetManifestPath`、`pythonPath` 及决策时限。启动和结束时检查候选原文件 hash、fit receipt 封口与 qualified 状态、训练数据 manifest 和每个样本 hash、fit receipt 对来源闭包的绑定、当前源码及 Python 可执行文件 hash；使用已有 Python `--verify-candidate` 校验该工具自己的 canonical JSON 封口、模型张量及 identity。要求 candidate size=11、架构匹配、`testOnly=false` 且 `runtime_admitted=false`；g5 测试候选无法进入。相关文件 hash、arena/Worker/编码器/推理代码及配置、运行环境被纳入 checkpoint 身份。哈希和封口检测意外变更，不等同抗恶意伪造。

每步在独立 Node Worker 中从完整序列化状态重建原生引擎，使用 `fastPolicyCandidates` 取得实时 16 维动作特征并补第 17 维，明确添加 PASS；encoder 按当前完整历史重新检查所有原生合法动作与 PASS 的 mask，然后执行 B 的关系网络 logits。只在合法 mask 内选最高分，同分取原生 `validPositions` 最小索引，PASS 排最后。主进程复核请求、行动方、状态 hash、候选身份、索引与原生合法性；选点或 PASS 均经原引擎执行。前后检查私有恢复状态，编码和推理只发生在隔离副本。Worker 从磁盘重读候选并校验 hash；已保存动作携带候选/receipt/manifest 身份、状态/合法 mask/logits 摘要及 tie-break，恢复时按完整棋谱和身份校验动作，不重新运行已完成的对局。

这不是对模型动作正确性的形式证明：恢复时不重算 logits，动作收据检查身份、状态、落点与可达性；进一步独立逐步重算可作为单独验证。模型表示自身不包含完整 history，history 通过原生合法 mask 和完整游戏状态维护。Worker 的启动、候选加载和推理计入响应时限；执行和保存另计，不能据此声称浏览器或手机端到端时限达标。超时/错误、截断与终局分开，不能混入完整对局胜率。

## 验证顺序（未运行）

1. `node web/tools/verify-relation-arena-adapter-20261118.mjs`：使用合成、未封口也未合格的 g11 数值夹具，仅测试合法 mask、确定性同分、PASS、身份漂移及原局面不变；资格门必须拒绝其假收据。绝不能将其作为训练或真实评估候选。
2. 获得合格真实 g11 拟合后，`node web/tools/verify-relation-arena-recovery-20261118.mjs --candidate <absolute> --fit-receipt <absolute> --dataset-manifest <absolute> --python <absolute>`：新临时目录进行两个截断短局、主动让出后恢复、原动作前缀保持、独立重放和重封口错误身份拒绝。此检查不构成真实强度结论，也不替代独立监督器的进程强杀、异常恢复、暂停/停止、损坏与重复进程演练。
3. 继续串行运行既有 v4、v3 与监督回归，另做真实候选的限时/设备校准和独立审查。长期无人值守评估前仍需冻结新配置及工件来源、测试监督器强杀与恢复，并通过既有可靠性要求；本次不启动对局或训练。

## 预定的开发评估协议（尚未验证或运行）

指定两条新开局：c 为 BLACK `[0,1]`、WHITE `[9,1]`；d 为 BLACK `[0,2]`、WHITE `[8,2]`。候选固定 profile 0，对手分别为 Minimax depth 3、`gail-all-sizes`、Greedy 和 MCTS（200 simulations、24 rolloutDepth、seed 20261118），每个开局双方换座，共 16 局。对手预算 5000ms，候选 profile 与 arena 响应上限均为 10000ms，每局最多 200 步。该轮是开发评估，不是盲测或产品准入；结果按自然终局、截断及各类失败分别报告。

`prepare-relation-arena-development-20261118.mjs` 仅在提供完整真实合格候选、fit receipt、dataset manifest 和 Python 绝对路径后准备新目录，原生重放并留存两个开局及各步证据；如果任何一步非法，保留失败记录并停止，不能按胜负改开局。随后验证工件绑定并生成 `DRAFT_NOT_FROZEN` 配置及 16 局日程；该脚本不会启动对局。开局合法性本轮尚未执行。即使草稿生成，仍须完成真实 g11 JS/Python parity、真实中断恢复和独立审查等前置工作，再依照已有授权冻结并启动。

`verify-relation-g11-parity-20261118.mjs` 接受同样四个绝对路径，只读核对合格候选、fit 记录及 40 个 prepared units；从各原生完整状态重新计算动作特征和 mask，与拟合缓存逐项比较，并检查 c/d 与各自一次非终局 PASS 后的状态。它将全部 44 个 JS observation 一次交给 Python/PyTorch，比较全 logits、合法概率与 argmax，记录最大误差和逐状态结果；允许绝对误差为 `1e-4`。失败或通过均不重训、不运行教师搜索、不修改原局面或已有工件。该检查是**同一 JS 编码输入的前向数值对照**，不证明 Python 独立规则/编码器与 JS 等价；目前尚未执行。

`verify-relation-arena-kill-recovery-20261118.mjs` 为 Windows 上的真实合格候选准备了新的独立监督恢复夹具，使用同样四个路径。它调用现有 supervisor 和 v5 arena，等待至少一个真实候选动作持久化，核对 launch、命令中的 arena/run/config 路径及 Windows 进程创建时间，再从同一原生进程句柄复核创建时间并终止；随后检查自动恢复、已存动作及 launch 字节保持、逐 attempt 退出收据、最终单元数、候选来源和原生重放，以及工作目录对应进程退出。对手使用 Minimax depth 4、5000ms，以增加真实在途窗口；如果进程提前结束则报告 `NO_INFLIGHT_FAIL`，不能当作恢复通过。两局最多各 4 步，终局与截断分开，仅验证新 profile 接线，不代表棋力或覆盖所有故障模式。脚本设置 120 秒绝对预算和更早的监督器截止；执行时也需由调用方设置 120 秒外部上限，以涵盖文件系统阻塞等无法由脚本内定时器可靠中断的情况。目前没有真实 fit，也未执行该夹具。
