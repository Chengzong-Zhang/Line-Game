# 续训数据准备与复用：独立静态审查

2026-11-18，只读代码，未启动教师、搜索、训练或测试。受审版本：`web/tools/prepare-defensive-continuation-20261118.mjs` SHA-256 `39d7bb3f9765b6987ac12177d1c52347ca323edc099b400ff21cc19216ecc7eb`；`web/tools/verify-defensive-continuation-adoption-20261118.mjs` SHA-256 `4d39668d789a76506d99920111f402fa071dd8c943363835bbedc6a3df873867`。所审路径未发现必须阻断的缺陷；静态检查不替代实际采纳和恢复结果。

- 准备器要求父 campaign 的监督完成、身份、输入/计划/job、来源、32/8 结果和 40 条 lineage 一致；检查每条父 receipt，选择原有 40 条合格记录。每条逐字节复制 `input.json`、manifest、checkpoint、progress 与 sample 共 5 文件，源和副本均检查封口、哈希、完整来源状态、合格生产者完成记录与身份。父预算必须与续轮固定的 30 秒/100 万节点及验证 45 秒/100 万节点一致。
- 生产者身份由 source hashes、原始单行输入字节、搜索设置与教师契约决定，不含 producer run root；新 campaign 自身身份仍绑定新 run root。前 40 行排列为复用的旧合格样本，新目录已有对应输入与完整样本，现有 campaign 源码会走 `RECOVERED_SAMPLE`、然后按完整 `producerProof` 核验并生成新 campaign receipt，而不是正常调用教师生产。若证据不满足要求应失败，不能自动声称已复用。
- 原 389 中 40 合格被复制，25 条已尝试失败排除，剩余 **314 未处理 + 10 旧配额跳过 = 324 个新候选**；校验 train/validation 及分组关系。新目标总量为 96/24，扣除原 32/8 后仍需新合格 64/16。新候选按照 split 4:1 穿插，组内依 early/middle/late 和黑白交错；train 组轮转起始顺序为 b-0、b-1、b-2、b-3、a-0、a-1、a-2、a-3，validation 为 b-4、a-4。这增加开局 b 的早期尝试机会，但不能保证最终合格分布或通过率平衡。
- 200 个复制文件、父映射、输入、计划与 ready 等纳入新监督身份，绝对截止不晚于原任务起点 +8 小时，ready 最后写。需核对实际选择的截止和运行身份，不能将 `suggested_deadline` 当已执行的实际截止或延长总时窗。
- 现有 campaign 的 `attempted_inputs` 与 `attempt_starts` 会包括前 40 个 `RECOVERED_SAMPLE` 采纳动作，不等于新教师搜索次数。对外统计应按 parent-import 映射拆出旧合格与新尝试/新合格/新失败，且原 25 次失败留在父轮，不混作续轮失败。配额跳过与未处理也不计入新搜索分母。
- g5 夹具代码复制两份真实已完成的生产者证据，测试输入键顺序、预算与文件破坏拒绝，并在写 receipt 后注入 worker 中断，期望监督恢复、两个 `RECOVERED_SAMPLE` 及原样本哈希保持。夹具并未运行；它也未用插桩直接证明教师没有调用，其无重算结论来自当前源码分支分析。实际 g11 采纳、监督恢复和新数据完成均须以对应运行证据分别报告。
