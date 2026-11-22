# V4 终评 R4：独立只读审查

审查快照：R4 preparer SHA-256 `5ac1e2490480baecdb46f69f656c90e7a613c64d963f1559decdbb653509360d`，checked runner SHA-256 `ffb65009d6436613d1b5ab967bcf5f3889e7117dfe25036fde050a134675de0f`。负责人随后仍在修订准备阶段的原子落盘；新字节须另行复核，不能沿用本快照作为新版验收。

1. 原 R4 将 v3 计划写入 `final-transfer-v2-20261122`，与协议及 V4 power helper 指定目录不一致；旧目录已存在时会直接失败。负责人改为 `final-transfer-v3-20261122` 后，已只读核对一致。
2. 原显式候选接口可在 g2 完整时传入 g1，违背固定选择最新完成 fit 的协议。现已加入 g2→g1 顺序、400 updates 收据检查、候选路径与哈希一致性校验；较新 receipt 损坏时拒绝回退。`--best-checkpoint` 仍是协议规定的独立诊断，不等于本次默认选择。
3. 原 checked runner 在验证开始时取当前时间；若哈希检查跨过截止仍可能进入 V8。现已在第一轮检查后及最终调用前重新检查真实 `Date.now()`；外层监督器仍是独立硬截止的一部分。
4. 已识别中断准备的恢复风险：在固定 run 目录逐个写文件时崩溃，会留下部分目录并使重试因目录已存在失败。负责人正改为同盘 staging、同步和不覆盖的幂等提交；**新实现尚待独立复核**，不应据此声称恢复已通过。

静态检查表明两批各 16 局、四前缀 × 四对手 × 双座，批 B 的启动前检查要求批 A sealed supervisor COMPLETE、最终 attempt 干净退出、进度和 16 局顺序一致。冻结 R2 开局的原字节 hash、旧 V3 config→V4 recovery receipt 连接、最终 replay 和 candidate fit manifest 的轨迹/状态重叠检查均在路径中。独立只读重算当前 V4 cycle 与 config/source pins 的身份一致，99 个 source pins，旧 config hash 与 recovery batch 绑定一致；这不替代终评时对最终 replay 的实际检查。

`node working/tools/verify-FINAL-TRANSFER-v3-20261122.mjs` 在上述 runner 快照退出 0，验证 G5 配置、两批及合成启动门禁，实际 worker 和模型调用均为 0。审查时 g001 fit receipt 显示 400 updates，但 cycle 仍为 RUNNING/dev、完成代数 0；按该时点不能准备或启动终评。训练运行中状态可能继续变化，启动应重新读取现场。

## 后续原子落盘差异复核

负责人完成修改后的 R4 preparer SHA-256 为 `962ed2b551b53f855b6c535333a585ca3ebe1eccc02114c79082a808c90ce022`，runner SHA-256 仍为 `ffb65009d6436613d1b5ab967bcf5f3889e7117dfe25036fde050a134675de0f`，合成测试 SHA-256 `10a7249cccd623f4a2d9b828abed7f22441e6c8c6c3c8c6940839ff13f51d6be`。`put` 先检查已有文件，仅接受字节完全一致；新文件写同目录独占临时文件、同步文件内容，再通过 hard link 独占发布。并发另一方先发布时重新比较字节，不覆盖不同内容；run 和 batch 目录递归创建后分别核对真实路径。

独立重跑 `node working/tools/verify-FINAL-TRANSFER-v3-20261122.mjs` 退出 0；合成检查覆盖孤立半写临时文件、同内容并发发布、相同内容重复调用及不同内容拒绝并保留原字节，G5 与启动门禁同时通过，实际模型和 worker 均为 0。本轮没有真正终止准备进程、模拟系统断电或运行完整 preparer 的中断后恢复；代码同步了文件内容，未在此证明断电时目录项的持久性。因此支持文件级进程中断与重试设计，不将其扩大为已完成完整断电恢复验收。
