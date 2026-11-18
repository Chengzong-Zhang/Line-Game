# C 隔离训练器与可靠恢复：可实施契约草案

最新验证增量：用户追加10分钟窗口已实际完成并关闭，6项合成Python恢复及24行CPU/CUDA/JS数值通过。后续仍缺真实原生prepare→Python→JS及C监督/强杀，已确认fresh mkdir与supervisor预建目录的EEXIST接口冲突；不能用合成通过替代这些门。详见 C-ENGINEERING-WINDOW-RESULT-20261118.md。


后续实现状态：本文件是先前的接口设计，不再代表“尚未写任何代码”。持久prepare、Node controller、Python trainer/恢复fixture与正常trained JS推理已有隔离源码；prepare和三项Node工程检查实际通过，Python仅AST/静态复核、未运行Torch。当前状态与证据以NATIVE-C-TRAINER-IMPLEMENTATION-RESULT-20261118.md为准；数据生产、真实恢复、监督、棋力等门仍分别未完成。原设计中的路径/字段例子应对照实际schema读取，不能据本文宣称门已通过。


2026-11-18。本文最初按当时源码设计下一步；写作时没有实现训练器、运行训练或证明恢复，后续实现状态见顶部增量。用户已授权本 Goal 新增终局价值及近似自对弈来源；v1 教师旧合同和冻结来源仍保留。原绝对截止 `1794981188343`（北京时间 13:53:08.343）不重置，不自动启动第三轮长期训练、发布或普通档位替换。现有 697 条及两条已观察立即 PASS 胜开发证据只用于工程复核，不回灌训练/盲测。训练数据、棋力和产品准入分别核验。

后续实现增量：`native-policy-value-target-unit-v1.mjs` 已把原始trajectory/proof字节pin、原生资格重放及特征编码串为内存消费模块，root短fixture exit0/853ms。它可作为下面准备器的单元生成函数参考；还没有来源/split清单、持久准备checkpoint或trainer。详见 `working/docs/verification/high-level-ai-20261117/NATIVE-TARGET-UNIT-RESULT-20261118.md`，不能将本增量当下面全部门槛通过。

## 0. 当前可复用的真实接口及边界

| 已有位置 | 实际能力 | C 的接法与缺口 |
| --- | --- | --- |
| `web/tools/defensive-neural-prepare-v1.mjs` | 原记录逐项读/资格复核，序号 prepared unit 独立封存，checkpoint 记录有序前缀；识别下一项已落盘但尚未索引的 unit，校验后补索引；校验输入与 progress | 借鉴/抽取机制，不直接冒用只认识 v1 教师的 `qualification.search/contract` 语义；为 C 定义来源类型、证据重验和幂等索引 |
| `web/tools/train-defensive-policy-v1.mjs` | B 控制器绑定样本/来源、调用准备器，向 Python 传 payload；结束后核原候选字节和 Python 自有 canonical seal、重查来源/准备结果并形成 fit receipt | 保留 B 原文；新控制器另建 schema 与收据。不要在 Node 重 `JSON.stringify` Python 浮点封套后再验 seal，保留完整原始 UTF-8 字节及其 SHA |
| `web/tools/train_defensive_neural_v1.py` | `Policy`、Adam、CPU/CUDA/独立采样 generator RNG、`step`、权重/优化器、原子封套 checkpoint 与 progress；只从 train 采样，validation 在无梯度下评估 | 用作状态/顺序参照，不在原文件追加 C；scheduler、混合源采样和 replay 身份须在 C 新增并验证。B 既有恢复证据不能转成 C 已通过 |
| `web/tools/supervise-ai-experiment-20261117.mjs` + `supervise-three-player-job.mjs` + `windows-job-guardian-20261117.ps1` | job/identity_files、独占 lease、绝对截止、attempt/exit、有限无进展重启、PAUSE/STOP、Windows child 生命周期 | 可作为外层宿主，先核 C progress/status 与该宿主兼容、实际命令和 source closure；C worker 仍必须自行验证 checkpoint，不以进程存活或自动拉起冒充恢复成功 |
| `web/tools/native_policy_value_core_v1.py` / `native-policy-value-inference-v1.mjs` | 隔离未训练双头，共享 trunk；B 的 20 张 policy 参数 weights-only 导入，新增 value 4 张；value2 零末层；Python 以 `candidate_json` 原文+SHA 验 Python canonical seal | 当前 loader **只接受 `UNTRAINED_VALUE_HEAD` 且 value2 全零**；它和 JS 正常入口不能直接装训练后非零 value。另建明确的训练后 schema/验证和 JS loader，不通过 test-only 入口伪称正式候选 |
| `web/tools/terminal-selfplay-targets-v1.mjs` / `qualify-native-immediate-win-v1.mjs` | 前者从新局原生重放真实完整轨迹，按实际 actor 给自然终局 value；后者重放前缀和已声明终局根、重核合法根及即时胜证明 | 复用其限定规则域和函数；它们的 source/config 声明不自动构成已认证生产来源，最终消费者仍绑定来源证据。当前证明到 `+1` 不意味着唯一最优或探索了全部后续 |

源码哈希仅作为本次定位：B 准备器 `556b404c97ef9a15c21635431e7af073f34b923b6f21ba44818b10931b36ae91`、B 控制器 `b129e86cd01980918c59e2c293acd8de0c2d43f8bbac41960f0955b20f90f78f`、B Python `885212439c54a45434596607cba7ae86cdc131dbe71910c41ca31b3d97e3f3a7`；C Python `3ac9b0bf15b300f721be4ed6e7924ea935233d67f5fae3ffa61bad98d4abb679`、C JS `05ff29a6b8f0a2e8348906cb0120a56247ac0e8181bd389ce58e9dc48b41888c`。真正启动前重新冻结完整实际依赖闭包与环境，不以本文 hash 代替现场核查。

## 1. 第一增量：冻结数据清单，不在线造数

首版先支持不可变的已完成数据集拟合，**不在训练 worker 内并行生成自对弈**；这是减小恢复事务边界的设计选择，不是自对弈已完成。建议新增：

- `web/tools/prepare-native-policy-value-data-v1.mjs`：读唯一 `manifest.json`，核 domain、来源组、split、每单元稳定 ID、路径及原始字节 SHA；逐条用对应版本生成器/消费者重新验证并编码，产独占 `prepared/<index>.json`、准备 checkpoint 和紧凑 receipt。对训练/验证/最终留出按对局、分支/开局族分组隔离，并审计相同完整状态；固定开局的公共起始与必经前缀例外须事先声明、计数，不能靠重排对象键或换 seed 洗掉同源轨迹。绝不从验证/最终留出抽样更新。
- `web/tools/train-native-policy-value-v1.mjs`：读取冻结 run 配置与 manifest，复用经评估的准备事务/监督器，启动下面 Python worker，并在完成前后重查原始输入、准备单元、源/运行身份及候选封套；发独立 `native-policy-value-fit-receipt-v1`。准备器的 unit 与 checkpoint 写入先后、孤儿恢复及 `progress_units` 必须与 supervisor 实际消费协议一致，不只复制 B 的 status 名。
- `web/tools/train_native_policy_value_v1.py`：只接收上述完成准备结果及冻结 config；新增 C trainer/checkpoint，复用 C 的 `NativePolicyValue` 与严格编码校验，不运行教师或原生生成器。通过标准输入传 payload 或使用只读 payload 文件时，明确 Python canonical 封套与 JS 字节边界；禁止凭 Node 浮点重序列化原 Python seal。

建议 manifest 按单位列 `{id, split, source_type, path, sha256, game_group, opening_group, source_state_sha256, actor}`，清单还绑定 schema、规则域、来源/producer/consumer/protocol hash、数据冻结标识和分组方案。每条 prepared unit 将**完整状态/轨迹或可定位的原始证据及其 hash**、encoded observation、原生合法 mask、actor、`policy_mask/policy_target/policy_kind`、`value_mask/value_target/value_kind`、资格证明及源单位映射一起绑定；不同目标允许同一状态组合，但各自来源身份和资格必须保留，禁止跨来源仅按 state hash 拼接而不检查 actor、规则和完整历史。

## 2. 输入资格与 mask（拒绝即 UNKNOWN/失败，不补造标签）

| `source_type` / 目标 | 要在准备和消费两端检查 | 不允许的解释 |
| --- | --- | --- |
| `v1_teacher_policy` | 用现有版本化 teacher producer/consumer，实际完成深度≥3、全合法根含 PASS、精确值；真实终局即时停叶，只有非终局叶要求现行实际对手轮次；检查合同、来源、target 与 17 特征 | 不把近似搜索或终局胜负重封为 v1；历史不合格结果不静默补证 |
| `native_terminal_value` | 从原生 genesis、完整轨迹/历史/actor 及每步前后身份重放，核原生自然终局的离散 area 与赢家；`γ=1`、中间 reward 0，以每个真实 actor 映射 W/D/L | 截断、取消、超时、错误、认输未受当前提取器支持的样本不可当自然终局；`value_mask=false` 时 target 必须 null，不填平局 |
| `native_immediate_win_proof-v1` | 用 `qualifyNativeImmediateWin(prefix, proof)` 原样重放/核根，核 producer/输入真实性、完整状态/actor/mask、证明根和自然终局唯一赢家；target 只分布在已核验的立即胜根，value=+1 | 不称完整对局回报、v1 教师或唯一最优证明；未知根不填失败/平局，不虚造 visits |
| `search_policy_approx`（后续独立生成器） | 绑定搜索规则/预算/seed、实际 actor、完整状态和合法根、每根 attempts/completed/UNKNOWN 及停止原因；按**预先冻结的新资格条件**核结果与目标 | 现有 terminal-only `POLICY_APPROX` 的 `policy_mask` 只说明有完成数并可归一，已实测存在严重 PASS/顺序偏差；不能因此直接用于产品训练 |

合法 mask 为原生完整历史重算，动作映射为 66 点加 PASS；tensor 只在元数据/状态/特征与 mask 一致后构造。策略目标非负、和 1、非法动作值 0；空策略用 false/null。价值只能是对应来源允许的 `[-1,1]` 及明确实际 actor；空价值用 false/null。首版自拟权重和任何 bootstrap 均须另列来源，不得混同完整终局。

## 3. 单步训练与模型隔离

冻结 `{parent_candidate_raw_sha256, parent_seal, dataset_manifest_sha256, prepared_index_sha256, source_closure, domain, mode, seed, batch_size, per_source_sampling, alpha_policy, alpha_value, optimizer, scheduler, precision, device, total_updates, absolute_deadline}`。`weights-only` 只从合格 B 候选原始字节迁移 20 张参数并按新 seed 初始化 value，不继承 B optimizer/RNG；同一个 C run 的 **resume** 必须加载它自己的完整模型、优化器及随机状态，二者不可混为一谈。

先固定两种独立对照：`head_only` 冻结全部 20 张 trunk/policy 参数，只优化 4 张 value 参数；此时 policy CE 可记录为常量指标，不能称其训练了 policy。`joint` 按冻结参数集合和权重同时更新 trunk/policy/value。每个 batch 将有效策略 CE 按 policy 有效项数单独平均、有效 value MSE 按 value 有效项数单独平均，再乘各自权重；空集合跳过对应项，两个有效数均为 0 则拒绝/跳过并记录，不产生 `0/0` 或 `0×-inf`。验证集仅 `no_grad`；target 资格先验于 loss。固定采样来源比例、同 seed、样本和更新预算时，head-only 与 joint 是不同参数约束的控制，不保证泛化或棋力。

真实有限 fixture 曾发现同一观察+虚拟目标下 joint 两步可使策略 logits 明显漂移；有界 head-only 在该输入保持旧 policy tensor 精确不变，**这是单样本工程对照**，不能扩成所有策略行为或证实价值学习。将 value head 零末层首步梯度、第二步实际梯度、head-only 20 tensor 前后 `torch.equal` 和同输入 B/C logits 保留为新训练器回归；value1 梯度全零时只报告，不修改样本迎合结果。

训练后用**新版本**候选 schema（例如 `lifeline-native-relation-policy-value-trained-v1`，具体字段先冻结）和状态 `FIT_PENDING_STRENGTH_VERIFICATION`、`runtime_admitted=false`、实际更新数/父hash/数据与配置身份；权重数量、形状、有限值、value 非零、数值 seal、checkpoint 身份与训练收据必须一致。独立实现非零 value 的 JS 正常加载与 Python 对照，明确合法 mask 和 actor 视角；现有 `UNTRAINED_VALUE_HEAD`/`nativePolicyValueTensorScoresForTest` 不能作为训练后正式载入接口。完成候选导出不意味着已验证棋力、手机时间或产品准入。

## 4. 持久检查点、事务与恢复接口

每个准备单元和每次已提交更新是幂等边界。新 `native-pv-checkpoint-v1` 至少包含：

1. 不可变 `identity`（配置、完整来源/代码依赖、准备单元索引与输入 bytes、父候选、规则域、采样方案、运行环境/版本、设备及 seed 的 hash）；`update_step`、数据资格准备前缀、progress 状态与总额；dataset/replay manifest 和分组索引及其 hash。
2. 完整 model `state_dict`、optimizer（含 Adam step、momentum/variance 和参数组/冻结关系）、如启用 scheduler/scaler 的状态、CPU RNG、每个实际 CUDA RNG、独立 batch/source 采样 generator RNG；若有自定义 Python/NumPy RNG 或数据增强，也须保存其状态；未启用的组件显式 null。采样游标/顺序、按源比例或优先级、训练/验证隔离与任何混合进度均可恢复。
3. 对未来在线自对弈另存 game ID、完整原生状态/规则历史、双方模型版本、搜索和对局 RNG、tree/replay 索引、已经提交的动作/终局和当前在途工作；树不能精确恢复时只回滚到**未提交**动作的重建边界，不重跑已提交对局或改其记录。首版静态数据 trainer 不假称具备这部分。

沿 B 方式先将 checkpoint payload 独立序列化、算 SHA、临时文件写入并 flush/fsync，成功解析/封套校验后同目录原子替换；再原子写 progress。准备 unit 先持久再写带 hash 的索引；启动时仅把**下一项**内容、身份和资格都一致的完整孤儿补索引，不接受跳号、重复 ID 或冲突文件，残缺尾部隔离保留。若 progress 落后且 checkpoint 可验证，可按约定前移到唯一可证明已提交边界；progress 领先、缺失已提交 checkpoint、hash/身份/参数组不一致或任何源漂移必须拒绝，不能重封凑一致。

每次已完成 optimizer update 与 RNG 作为一个 checkpoint 事务提交：崩溃前已提交的 step 不重做；崩溃发生在 optimizer.step 之后、持久化之前时，放弃未提交内存结果，从先前 checkpoint 的模型/optimizer/RNG 和采样状态确定性重做该**未提交** step，不能把中间参数当完成。有限重试/无进展限额、退出码、独占锁、独立 supervisor、PAUSE/STOP、保留原绝对截止、必要时登录后恢复均须有可验证收据。`resume` 不自动清除用户暂停意图；若沿用现有宿主的 `--resume` 清标语义，明确由用户授权的恢复动作触发并检查，不能后台无条件清标。

## 5. 红绿与冻结 pilot 门（均尚未执行）

1. **资格负例。** v1 根/深度/源资格缺失、伪即胜、错误 actor/根/完整历史、非法 PASS mask/target、伪终局、截断伪 value、NaN/shape/权重多缺、跨组重复、目标种类混淆、篡改 unit/manifest/source 均拒绝；反例先在新测试中证红，再修后证绿。Python canonical 候选原文经 Node 运输、外层SHA与原seal分别核；重序列化损坏应拒绝。
2. **单元/更新原子性。** 对 prepared 写前、写后索引前、半写、错误孤儿、checkpoint 写前/写后 progress 前、optimizer.step 后未提交、候选写后 receipt 前分别注入故障；验证从可证明边界恢复、已提交单元不重复、索引不漏不重、坏尾部隔离。对照同一 seed 的干净/中断运行，逐字段比较 model、Adam step/moments、可用 scheduler/scaler、CPU/所有CUDA及采样RNG、数据索引、step/progress 和最终封套；对不同硬件/非确定性后端不能默认位相等，先冻结环境与确定性设置并记录容差或拒绝。
3. **监督与状态。** 实际强杀 worker/host、监督者重启、重复启动互斥、PAUSE/STOP、生存与退出码、原截止、无进展重试上限、源/配置/optimizer/RNG/数据篡改拒绝；证明登录恢复路径（如本机需要）与不覆盖他人任务。要区分本次 C 新证据和 B 曾通过的 Job Object/恢复测试。
4. **有效目标与数值。** head-only/joint、policy-only/value-only/both/各空 mask、缺失来源；新训练后候选封套、非零 value 的 Python/JS同输入比较、非法概率0、PASS 映射/完整 actor 身份；保持旧 B policy 对照。用受控小盘可独立查的状态；旧已看开发样本只能作工程 fixture。
5. **启动前冻结。** 先批准/记录本阶段有效计算预算，完成新监督恢复门、来源分组/资格审计、每个阶段吞吐/成本、磁盘/显存、最大游戏/更新、绝对截止、独立对手与终止规则。小 pilot 未满足门或成本不足时停在证据不足，不把准备完成或无错误数值当可训练/可发布。原截止后如需新增计算窗口，以用户已明确的授权及后续决定为准，不借 resume 改截止。

## 6. 依赖顺序与最小可交付

先实现并测 **C 冻结数据清单/资格重验** → 静态数据 **head-only/joint 小步 trainer + 原子 checkpoint** → 同配置中断/监督红绿演练 → 独立 **trained candidate loader/数值对照及receipt** → 新来源成本校准和隔离小 pilot → 已冻结的独立强度、iPhone 离线十秒和真人验收。各步分别固定文件职责、运行命令、source/config hash、状态和失败分母。完成前一项不隐含后一项；当前仅交本设计文档，不修改运行中或冻结证据。
