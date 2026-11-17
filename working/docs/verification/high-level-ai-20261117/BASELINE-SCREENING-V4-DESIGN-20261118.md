# 产品起点保护规则筛选：v4 静态变更方案

状态：仅设计和新配置草案；当前筛选仍使用冻结的 symmetric-v1，不修改其 66 项来源、不改变进行中的 job。现有 runner 严格校验 schema/设置，不能执行本草案。只有当前运行完全停止、证据独立验证且总控授权后，才能修改代码、冻结新任务并测试；不得用新源码覆盖旧 job 的源码身份或原始证据。

## 精确触发与来源

- 提交 `5048c6598322241dbe40ab205042feb476df67a9` 中，`GameController.js:257–260` 为未显式传入保护规则的双人 triangle 本地局选 `duel-first-unprotected-v1`；`GameEngine.js:520` 的裸构造器缺省为 `symmetric-v1`。`GameEngine.js:1110–1125` 对前者不保护先手的根邻域。当前 arena `run-ai-baseline-arena-20261117.mjs:20–30` 未传该字段，故为 symmetric-v1 对照，而非产品 UI 缺省的精确复现。
- `AIStateProtocol.js:32` 对 symmetric-v1 省略字段，以历史兼容的缺省语义表达；非 symmetric 规则会显式序列化。当前 job 的开局 proof、动作 `before/after` 和 Worker request 均由同一序列化及源码身份绑定，但不能声称当前 state 每次显式写了 symmetric。无字段按 `GameEngine.js:520`、`AIStateProtocol.js:94,114–136` 的缺省约定还原。
- 当前 Python `core.py:965–973,1082–1098` 无闭轮廓时计零；Web v3 的 `GameEngine.js:2457` 计入己方点/线。见独立编码审计；规则差异本身不能解释某次胜负。

## 候选与最小改动（尚未实施）

`web/tools/configs/baseline-screening-v4-duel-draft-20261118.json` 复制已冻结 v1 的两开局、六 profile 和 20 项赛程，仅把 schema 改为 `lifeline-baseline-arena-v4-protection`，给 settings 加 `protectionRule: duel-first-unprotected-v1`，description 标记 draft；SHA-256 `e60e913e0af18bd62a439432d17713efda7917e5db6b7e3d37fa6b6a2fde3cff`。既保留相同模型/开局/换座设计，也改变了规则；两轮须分开展示，不能把不同规则池混合计为同分布样本。两前缀需在新规则下重新逐步验证，不假定与 symmetric 的完整状态哈希相同。

仅新增 v4 schema 分支：

1. 在 runner 保留现有不可变 `settings`，新增本地 `engineSettings = v4 ? { ...settings, protectionRule: config.settings.protectionRule } : settings`；v4 严格要求完整 settings 且保护规则精确为 `duel-first-unprotected-v1`。v1/v2/v3 仍使用原来的键集合和裸构造器，未知字段继续拒绝，杜绝静默改默认。
2. 将 `engineSettings` 显式传给 `prepareOpening(opening, engineSettings)` 与 `makeGame(actions, inspect, opening, engineSettings)`，所有创建和恢复路径一致；`config.openings.map(o => prepareOpening(o, engineSettings))` 显式闭包，避免 Array.map 把 index 误传为设置。不得通过模块级可变变量改规则。开局 proof 继续保存动作、前后 hash、完整状态/历史，v4 检查 `state.protectionRule` 明确为 duel；Worker 仍使用序列化原始规则和 request identity。
3. `sources(config)` 的 v2 动态依赖与模型资产闭包扩展至 v4；让 v4 沿用 v3 的 2–6 profiles、显式 schedule、身份/序列化、逐动作持久和错误边界。config hash 进入身份；新 job 配置、源码与模型哈希全部独立绑定新 run root，绝不 resume 旧任务。
4. 独立 verifier 单独加入 v4 的 schema/设置及显式规则断言，仍从完整 opening 原生回放并验证 schedule、actor、状态/历史、真实 Worker 与模型加载、终局和失败；v3 保持原接受行为。结果和配置记录分别标注本轮实际保护规则，旧 run 的缺省规则按旧代码约定验证，不能改写其状态/哈希。

## 验证门槛（未执行）

- 静态证明 v4 schema/source closure 包含所有可达模型和运行时，验证 draft 的 20 项恰好覆盖 5 模型×2 开局×2 座位，与旧冻结赛程一致；应额外比较所有 profile 和响应预算，确保唯一设计变量是保护规则及不可避免的版本/身份字段。
- 短 fixture 验证两种保护行为具体反例：固定 BLACK 为先手，在根邻点 `[1,0]` 上调用原生保护检查，WHITE 在 symmetric 为受保护、在 duel-first-unprotected 为不受保护；此检查仅用于验证规则，不冒充完整合法动作反例。双开局在 duel 规则逐手合法且非终局，proof 的规则、历史、根/行动方与状态哈希可复算；两个不同规则的 hash 应按实际序列化结果验证，不能预先声称必不同。
- 旧 v1/v2/v3 配置和静态输入回归、v4 缺失/未知保护规则拒绝、配置篡改和重封口的 prefix/actor/history/seat 损坏拒绝、逐动作恢复与同开局换座、真实受监督 Worker 强杀和截止不延长、独立 verifier 接受有效并拒绝不匹配证据。所有 fixture 在与其他计算串行的短窗口内跑，另行记录实际命令/退出码/哈希。
- 只有在新配置/代码经过独立审查、可恢复性演练、完整来源与资源绑定后，才新建独立 supervisor job。新的绝对截止与预算须由当时授权冻结；旧任务的截止、证据和完成状态均保持。小样本仍是 pilot，不得据此宣称最强或产品准入。
