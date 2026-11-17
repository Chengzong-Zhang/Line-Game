# 合格教师数据采样 campaign：设计草案

日期：2026-11-18。范围：静态候选已编写；尚未运行、无恢复演练、无训练或采样运行。冻结的旧 run、pilot、教师、数据入口和监督器均未更改。新 campaign 是否可用于无人值守，取决于实现后的独立监督和中断恢复实测。

## 现状与约束

`defensive-training-data-v1.mjs` 接受冻结的 `{id, split, state}` 数组，按顺序增量写已完成样本；遇到首条预算不足或实际深度不足，写 `incomplete-search.json` 与 `progress.status=NO_LABEL_INCOMPLETE_SEARCH` 后返回 78，不继续尝试后续输入。已有真实 g11 校准中，先保存一个合格 train 样本，第二个 validation 在单标签 30 秒内未完成；这个现象不能推断所有局面产率。

生产入口的 `SOURCES` 当前列明 14 项，绑定教师、引擎、状态协议、搜索及数据依赖；其 `assertSourceBoundDefensiveSample` 重算合法根、教师值及搜索收据、特征，使用可配置验证预算。`train-defensive-policy-v1.mjs` 当前消费者还要求单一 manifest identity、每条 sample 相同 identity、文件 hash、完整合同、来源哈希、至少一个 train 和 validation，并阻止完整状态跨 split 重复。独立单输入 run 的 producer identity 因输入不同而不同，**不能把其原 manifest 或带不同 identity 的 sample 直接拼接成消费者可读取的数据集**。

## 建议最小架构

1. 增加独立 campaign worker，输入为一次性冻结的有序、有限位置清单和预算/分层协议。原始全状态、每个输入 ID 和 split、资格合同版本、教师及数据入口来源、Node/监督与 campaign 代码、每次搜索/验证预算、最大尝试数和绝对截止时间都绑定 identity；源/配置/清单漂移时终止，必须新建 run。默认每个位置只做一次有界资格尝试；超时或计算预算不足记录失败后移到下一位置，绝不降低深度、降低逐席要求、用启发式或伪造标签。
2. 每个位置使用隔离、确定性命名的 shard run，向**原** `defensive-training-data-v1.mjs` 提供只含该位置的冻结输入。采样顺序和 train/validation 先由完整状态 hash 固定；禁止同一完整状态跨 split，同 split 内重复应去重或显式单独定义权重，不能靠不同 ID 逃过检查。每个成功 shard 保留原 sample、manifest、输入及哈希，来源必须为现行 v3 合同。失败 shard 原样保留 `incomplete-search.json`、退出码和原因；预算不足是未知，不能称该局面没有合法强行动或永久不可解。
3. 正常 producer 完成时，其写 sample 前已执行一次 `assertSourceBoundDefensiveSample`；campaign 复核完整 producer manifest/checkpoint/progress、原始 sample seal/hash、输入/合同/来源与确定性 identity 后继承这次结果，不再做第三次整树搜索。若中断后只看到 sample 而没有完整 manifest，则不能仅凭文件存在认领，须做一次 source-bound 验证。随后把原始 sample hash、源状态 hash、来源 manifest/input/合同/源 hash、验证方法、验证预算及 campaign identity 写入原子、可校验的完成收据。此后恢复先复核这些绑定和文件 hash；无漂移时采用已有完成单元，不重新跑教师，也不改写成功 sample。验证超预算与内容不一致分开，后者停止并保留现场。跨旧 run 导入尚未实现；若将来需要，必须显式列为只读来源并先完成全套验证，不能在原目录续跑或覆盖旧证据。
4. 失败也以稳定 `(input_id, attempt_index)` 增量、原子提交；checkpoint 的**尝试完成数**、合格标签数、各 split 数、预算不足数、实际深度不足数、未尝试数独立记录。只有无进展的进程意外退出可在冻结上限内重试；已经记录的预算不足不能被自动重复当成新的有进展单元。损坏/身份不符、未知状态或未通过证据核验直接停止。采用每个 shard 独立标识，防止某个失败阻塞后续计划或覆盖其他 shard。
5. supervisor 仍使用既有 generic 监督器，不修改其协议或 arena 文件。campaign worker 自己记录 `RUNNING/YIELDED/PAUSED/STOPPED` 和单调 `progress_units`；该计数明确是已提交的尝试 outcome，绝不冒充合格标签数。全部目标未达到但计划已耗尽时，campaign 明确记录 `PLAN_EXHAUSTED_PARTIAL`，对 generic 监督器返回 `STOPPED`/非成功码 75（并携带独立 campaign outcome），避免自动重试或被呈现为完整数据。工作截止时保留 `BUDGET_EXHAUSTED`。明确区分任务停止、样本计划遍历、标签目标达到和训练就绪。
6. 只有预先冻结的 train/validation 目标都达到、所有选择/去重规则被满足后，才能从合格子集封装一个新的数据集快照；快照的 `COMPLETE_DATA_NOT_TRAINED` 指**所选数据集封装完成**，不表示每个候选输入均成功，campaign 总账仍列出失败与未尝试。目标不达标时不得生成该完成 manifest 或启动拟合。样本的 label、源状态和特征必须逐字保持；为满足现行单 identity 消费契约，生成新副本仅替换外围 sample `identity`、重新封签和计算文件 hash，并附带不可变 lineage 对照（原 shard identity、原样本 hash、输入 hash、变更字段）。快照生成前后重新核对 label/source/features 字节等价、合同、来源及 split；最终必须通过现行 `loadDefensiveDataset` 或等价完整受控验证。新快照不修改任何旧 shard，不称此封装为重新标注。

## 长任务可靠性细节

- 外层固定绝对时间预算不得因 `--resume` 延长；每个 shard 的搜索、独立验证、进程启动及写收据成本都计入真实墙钟。单次原生搜索调用不能抢占时，deadline 在操作边界是软上限；外层既有 Windows Job Object/guardian 可以终止整棵进程树，需实测。
- 当前候选要求 plan 绑定具体 supervisor job，校验 job 的绝对截止不晚于 plan、输入/源码在 job 身份列表、实际 worker 命令与 plan/run root 相符，并核对 supervisor 状态 identity、attempt 和 guardian 启动收据中的 worker PID；不凭单个环境变量就宣称已被监督。时钟轮询与操作不可抢占仍可能产生短暂越界，不能称严格零误差硬实时上限。
- checkpoint 使用独立 lease、稳定 unit ID、封签和原子替换。状态迁移按「写样本/失败原始证据 → 验证 → 写单元收据 → 更新索引/进度」；异常留下的临时文件隔离，完整未索引单元按身份和 hash 采用。中断后未提交或未成功单元可以从对应 shard 的原生产器 checkpoint 恢复；不能对已验证成功标签重新计算，也不能重复计数失败。
- campaign 是 supervisor 启动的子进程；若再启动 producer 子进程，必须确认所有后代均被 Windows guardian Job Object 管理并在 supervisor/worker 意外退出时停止。PAUSE/STOP 优先在 shard 边界确认；在计算中的暂停需要明确向 shard 传播标记及有限宽限，必要时 guardian 中断，后续按 checkpoint 恢复。不得假定同步教师计算会主动响应标记。
- 被杀中间 attempt 的新尝试必须记录独立 attempt 身份、次数、退出码和在途证据；若同一 shard 正在恢复其已提交 sample，先核对并采用完整 sample，再考虑重试。重复 worker 由外层 supervisor 与 campaign 自身 lease 同时排斥；恢复前确认孤儿已退出。为避免边界竞态，收据、checkpoint、worker 退出与绝对截止均须独立演练。
- 不在生成过程里自动拟合、自动准入、启动八小时任务或发布。实际启动所用输入分布、预算、最大失败数、样本目标和人工可停止入口应另行冻结并经过耗时校准；强度和产品准入仍独立。

## 建议文件分工与验收

待总控确认后，只新增 `web/tools/defensive-data-campaign-v1.mjs`（或按最终统一命名）与 `web/tools/verify-defensive-data-campaign-v1.mjs`，必要的微小 fixture 放本次新增独立文件；本设计文档作为非冻结草稿补充结果。不要编辑当前 v4 arena 的源码依赖、generic supervisor、教师、原数据生成器或其他 agent 负责的拟合器。实际跨 shard 导出应通过公开 consumer API；若必须变更共享消费者，先协调所有者与文件职责。

在独立短窗口内至少验证：成功→预算失败→后续成功且后者不被阻塞；失败收据保留但不被标为 label；同状态跨 split 拒绝；缺失 validation 或目标未满足不生成 completed dataset；对原成功标签精确重封并通过现行消费者；中断于写文件/收据/索引边界后按 hash 采用；硬杀 worker/supervisor、重复 worker、PAUSE/STOP、绝对截止、无进展重试上限；源/输入/样本篡改和未知退出不盲目继续；确认所有后代退出及已完成标签没有重新跑教师。时间内无法完成时如实报告，不能以进程重启或 smoke 状态代替恢复验证。

当前静态实现对生产计划固定 `scope=g11-duel-v3` 与现行 `actual-replies-alpha-beta-visited-v3` 合同，验证全输入均为非终局双人 g11 三角盘、territory-v3、classic 和 `duel-first-unprotected-v1`；小盘 fixture 需要显式 `--test-only` 且只能放在 `working/tmp`。每个 split 达标后跳过该 split 后续候选，分别统计处理、实际尝试、配额跳过和未处理的分母。合格目标达成后先在 staging 构建，再完成 consumer 的 manifest/sample/split 检查后发布目录；原 producer 写入前 source-bound 验证及原/新样本等价由 hash 与收据承接。后续 B 消费时仍必须按其流程逐样本做严格原生复核，不能以 campaign 发布代替。恢复不重复已证明的教师搜索。该策略及 crash 边界仍须实测，不能声称已完成验证。

单输入的搜索和验证时间由冻结计划明确指定，失败后不会自动原预算重试；但代码不会替所有计划猜测合适的时间上限。如果配置者把单输入预算设得接近整个 campaign 截止，单个复杂局面仍可能耗尽大部分总时间。八小时计划必须先校准并冻结明显短于总时长的单输入预算，连同 producer 验证、后续 B 准备和拟合的墙钟成本一起计入。

输入去重对 JSON 对象键递归排序、保留数组顺序，因此只改变对象键顺序的同一状态会被拒绝。当前未把 `gridEntries`、边或 `historyHashes` 等无序含义的数组重新排序；如果这些数组重排后在规则上仍等价，现有去重不保证识别，分层和数据隔离仍需对此边界独立核验。
