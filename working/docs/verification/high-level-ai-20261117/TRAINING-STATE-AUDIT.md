# Defensive training v1 状态边界审查

2026-11-17，代码基线 `381d30035d639d6688d19b6726c986a95cafd3c6`；仅为有界确定性诊断，不是训练、棋力或全域证明。机器可读结果与来源哈希见同目录 `TRAINING-STATE-AUDIT.json`。诊断不改变训练实现或旧数据。

## 结论

1. **生成端当前拒绝 root-v2。** 教师调用的 `isolatedSearchEngine` 在搜索前拒绝 root-v2，故不能根据教师只枚举落点和 PASS 就断言现有生成路径已产生漏根动作的标签。本例 add/relocate 均得到明确异常 `Optimized multiplayer search does not support multi-root state.`；未生成标签。拓扑序列化结构不包含 v1 恢复器要求的 `gridEntries` 和 `historyHashes`，亦被恢复器入口拒绝；未实跑拓扑案例。
2. **消费检查未约束同一适用域。** 对同一合法前缀，取 classic 引擎产出的真实完成深度 4 标签，与 add 或 relocate 的完整源状态重新组合并重新计算源状态哈希；`assertSourceBoundDefensiveSample` 接受了两种构造样本。两源各有两条合法根动作，但该标签只覆盖落点和 PASS。此为针对检查器的构造性反例，非既有数据已污染或生成器输出错误的证据。训练器的 `loadDefensiveDataset` 调用该检查器，另有封装、文件哈希、身份及 17 维特征等检查；本诊断没有声称运行了完整数据集加载。
3. **root-v2 状态恢复不保真。** 通过原生 `playRootAction` 执行根动作后序列化，`engineFromTrainingState` 恢复为初始根及初始配额，虽然 Superko 历史数组保持相同，当前 position hash 却不同。随后双方均原生 PASS 一次：原局面该玩家无根动作，恢复局面错误多出两条。add 和 relocate 均复现；对同一恢复对象再调用 `restoreEngineRootState` 可恢复本例序列化状态。这不意味着补上该调用后教师就支持 root-v2。
4. **classic 的 custom 标志变化未构成本例规则差异。** 默认 classic v3 状态序列化含 `initialRoots`，导致恢复后 `hasCustomInitialRoots` 从 false 变 true；但完整序列化、当前状态 hash、合法落点及全部三个合法落点的一步后完整状态均一致。源码中该标志不用于 `GameEngine` 规则判断；这只证明本例及所查调用范围，不能外推所有状态、形状、人数或规则。

## 复现

在本 checkout 根目录执行 `node web/web前端/tests/verify-training-state-audit-20261117.mjs`。本次通过 Node `spawnSync` 增加 15000ms 外部超时，退出码 0，工具观测总耗时 1.22 秒；教师参数 `maxNodes=10000, timeMs=5000`，经典例实际完成深度 4。棋盘 g5、双人、triangle、territory-v3，固定合法落点前缀 `[2,0], [3,1], [0,1], [0,4]`，再从原生 `getLegalRootActions` 取第一项并用 `playRootAction` 执行；没有手改棋盘。两种根动作分别是 `root_add [2,0]`、`root_relocate [2,0]`。行动后对白方原生 PASS，再比较黑方根动作。完整状态经正式序列化器保存。

## 最小修正建议

- 为生成入口、直接教师入口和消费入口共享一个显式适用域检查，拒绝非 classic / 非 root-v1 以及拓扑输入；错误信息指出不支持，而不是依赖内部搜索器偶然拒绝。旧 schema 的历史兼容回退需由实际旧快照格式确定，不能无审查默认放宽。
- 若恢复器对外保留通用 root-v2 能力，则恢复 `roots`、`rootActionsRemaining`，校验 root 状态和身份并用原生动作回归；否则明确把恢复器本身限制在 classic/root-v1。动态根训练未来需要动作表示、完整搜索、根值、特征与消费端契约的版本化支持，单纯恢复根状态不足。
- 补固定回归：合成错域样本在生成和消费均拒绝；合法根操作后状态/历史/hash/合法动作 round-trip；经典状态的动作与序列化回归。冻结旧证据保留原样，不重标。

## 修复后的复现附记

上述命令和结果对应基线 `381d3003` 的修复前诊断。诊断脚本包含对当时错误行为的断言，修复后已将原始字节归档为 `baseline/verify-training-state-audit-20261117.mjs.txt`，SHA-256 仍为 `b973e3019b663e6cce2a2c10bbcb0d9ca86223ef50fbba1dd4393bd5c47691c5`。需要复现旧结果时，在该基线的隔离 checkout 中按原测试相对路径放置归档源码后执行。当前正常回归入口为 `node web/web前端/tests/verify-training-state-fix-20261117.mjs`，后续消费者验证另见 `CONSUMER-INTEGRITY.md`。本附记保留前述历史观察及其证据范围。
