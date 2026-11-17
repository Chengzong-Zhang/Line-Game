# Defensive training v1 状态边界修复

2026-11-17；基线 `381d30035d639d6688d19b6726c986a95cafd3c6`。本报告是修复后的独立收据；`TRAINING-STATE-AUDIT.*` 和其对应诊断保留修复前的记录，后者断言的是旧行为，不应作为修复后的通过测试。

教师、数据生成和样本消费检查现共用 classic/root-v1 坐标棋盘适用域门槛；root-v2 和拓扑源在相关入口明确拒绝。未改变 v1 标签结构、contract 内容或退役入口。`engineFromTrainingState` 继续支持合法 root-v2 坐标状态：核查根与配额的完整性、坐标、模式关系及可用的根身份，再复用 `restoreEngineRootState`。根不要求仍为己方节点，避免引入未经证明的生存假设。classic 旧快照完全缺失根和配额时仍按初始根回退；部分字段和矛盾字段拒绝。

验证：

- 新回归 `node web/web前端/tests/verify-training-state-fix-20261117.mjs`：修复前在 14 项预期处失败，修复后 18 项全部通过。测试用真实深度 4 classic 教师标签与合法 root-v2 源拼装、重新密封并附 17 维特征，实际调用 `loadDefensiveDataset`；add/relocate 两种错域数据在修复前都被加载、修复后都被拒绝。
- 同一回归使用原生合法棋步和根动作，对 add/relocate 根动作前后进行完整序列化 round-trip，动作后核对 position hash、合法动作和随后的原生 PASS；还检查损坏的 classic 根、配额和身份。该测试覆盖有限状态，不证明任意历史均可达或所有规则状态均已验证。
- `node web/web前端/tests/verify-defensive-training-v1.mjs` 通过：经典 v2/v3 深度 4 教师、精确根值比较、数据生成与完整加载、微型拟合及恢复等既有回归正常。微型回归不构成产品训练或棋力验证。
- 单次外限依次为红测 15 秒、绿测 15 秒、既有回归 25 秒；工具观察耗时分别约 1.05、1.02、2.19 秒。源码和新回归均为 LF；`git diff --check` 通过。原始源码及红绿输出保存在 `working/tmp/high-level-ai-20261117/training-state/`。

现有数据/检查点绑定原源码哈希；修复改变源码哈希，旧运行应按其既有身份检查处理，不能重标历史样本或静默迁移。多起点标签尚不受支持；状态可解码并不代表教师已能搜索或训练这些模式。哈希与样本封装用于完整性和身份检查，本修复不证明任意用户提供历史的可达性。
