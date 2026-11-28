# 固定候选教师工具 v1

状态：核心与作业恢复验证通过；**真实 late 成本、教师质量、标注、训练均尚未完成**。

`web/tools/multiplayer-fixed-teacher-v1.mjs` 只比较 GNN placement argmax、medium、simple300、1200-node minimax 的首选去重集合。候选保留全部来源标识；minimax 节点预算不是墙钟保证。每个候选按同一 horizon × response 集合独立续局；每一步走真实引擎，并用原生离散 area 评分。非终局评分仍是含 coverage/reach 的启发式，只有自然终局份额是终局结果。

全部 cell 完成后才生成候选集合内 soft target。文件使用 `comparisonIndices`／`comparisonMask`／`conditionalTarget`，故意不提供全 legal `target`；未比较的合法步没有负标签。少于两个 placement 或教师首选 PASS 均不进入拟合。`singleRoot` 只允许成本校准，只测 GNN 首选的完整续局，不产比较标签，但 proposal 的其他策略成本仍单列。

`multiplayer-fixed-teacher-job-v1.mjs` 从新 late episode 中按 `sampleId` 读取完整规则状态，验证输入文件、源码、模型及协议哈希。默认使用数据目录的冻结 runtime；可通过 `runtimeSourceRun` 指定独立冻结的 v5 教师 runtime，数据行为来源不随之改变。成本模式只允许 train 状态；开发标注不允许打开 sealed heldout。成本 sampleId／observation hash 的永久排除由新训练装配协议明确执行。

每个候选续局逐动作原子 checkpoint，恢复时先用真实引擎重放已保存动作，再恢复尚未完成的决策。完成的 cell 原样保存；正常 budget 耗尽保存永久无标签结果，不能无限重试评分。异常与损坏分别处理：意外进程退出可恢复，身份／配置／checkpoint 损坏拒绝执行。作业使用 OS lease、PAUSE/STOP、正常分段 YIELDED、独立 supervisor，最多三次异常／无进展重试。

准备命令为 `node web/tools/multiplayer-fixed-teacher-job-v1.mjs prepare --root <新目录> --config <冻结配置>`。实际启动使用 `node web/tools/multiplayer-fixed-teacher-launch-v1.mjs --root <目录>`；暂停恢复在同一 launcher 后加 `--resume`。首次启动创建 immutable `absolute-budget.json`，guard 与 worker 都核对原始截止时间；不能直接使用通用 supervisor 的 `--resume` 取得新时间。通过目录内 `PAUSE`／`STOP` 文件控制作业。`verify` 模式重新验证已保存结果，不运行缺失 cell。

本次证据：

- [核心分数对照](fixed-teacher-core-v1.json)：3–6 人的48个真实 Engine cell，与完整原生 rollout 的分数／area margin 逐位一致；4组中断续局动作、终态和评分保持。该收据绑定 v5 Search/Rollout。
- [作业恢复](fixed-teacher-recovery-v1.json)：13项检查，包括真实 worker 退出、半写隔离、完成 cell 字节保持、损坏拒绝、重复排斥、暂停／停止、预算正常耗尽、supervisor 死亡恢复、detached launcher 暂停恢复保持原始截止，以及过期预算拒绝。
- [源码绑定复核](fixed-teacher-recovery-current-binding-v1.json)：11个恢复 fixture 的66项 implementation hash 均绑定当前版本。作业 fixture 使用冻结 v4 数据/runtime，与新 late 状态的成本和棋力结论分开。

这些检查只支持规则评分与恢复实现，不证明教师强于 medium／GNN，也不授权以不完整 cell、单根成本或条件 CE 代替新模型对战门槛。
