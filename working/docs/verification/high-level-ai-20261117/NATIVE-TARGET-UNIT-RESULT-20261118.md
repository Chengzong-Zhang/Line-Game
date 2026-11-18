# 原始证据至 C 目标单元的消费检查

2026-11-18，root 实际执行 `node web/web前端/tests/verify-native-policy-value-target-unit-v1.mjs`，Node v22.22.3，退出码 0，约 853 ms。外部上限为10秒和原截止剩余时间的较小者；未触发超时。这是内存数据消费短回归，没有训练、GPU、自对弈数据采集或棋力结论。

`prepareNativePolicyValueTargetUnits` 在首个 await 前复制轨迹与可选证明的精确 Uint8Array，分别匹配调用者独立提供的预期 SHA，再解析。完整自然终局经过 `extractTerminalTargets` 从 genesis 重放，并在第二次逐步重放的每个真实 actor 决策上构造 observation/value-only 单元；即时获胜类型还调用 `qualifyNativeImmediateWin` 重核前缀与根，只对确实核出的 +1 根产生 policy/value 单元。编码核完整序列化 state 不变、原生 mask 与 observation 一致。

截断/error/timeout/cancelled 不产生终局 value 单元；即时无获胜证明也不产单元。它拒绝直接交入资格JSON、encoded自报、approx/teacher种类或混入多余proof。g5必须显式testOnly，g11使用当前限定产品域；返回顶层和每单元都标 `test_only` 与 `runtime_admitted=false`。单元带原字节身份、完整规则state、真实actor、合法mask、observation、目标类型与各自有效mask/null。

短回归覆盖g5双PASS自然平局、g11七步前缀即时PASS胜、自动skip后同人连续行动的目标视角，以及错hash/actor/proof/种类、截断不填0、全UNKNOWN不产unit、源字节与请求kind在await期间改写、输入保持不变。详细执行收据在 [NATIVE-TARGET-UNIT-RESULT-20261118.json](NATIVE-TARGET-UNIT-RESULT-20261118.json)。源SHA为 `4b722bf8948eb1ffd8b103443c83e2da2cac12e2dad81587f13b94573c6b33ed`，测试SHA为 `9c0fba2b68581aa6f6a392df67dce10a862a15aa4018c978f665a6372cd50935`；root在运行前后核对所列十个直接/支持输入源，未穷尽全部传递依赖/运行环境。

调用者选择预期SHA仍是信任入口，源/config声明不因此被认证。输出是可变内存对象，不是已认证split manifest或持久资格缓存；未来trainer不能仅信其schema/hash就准入。需要另行冻结来源组与开局分割、重新核对实际源闭包、完成逐单元持久事务/恢复及训练消费交叉验证。模块自身没有内部deadline，未来批处理需上层监督与停止机制。它只使用同一原生规则实现，697旧开发记录和两个已观察prefix未被回灌为新训练数据。

Terra xhigh 对最终源/测试及原收据只读复核：十项源hash均匹配，收据SHA为c0a531cbe6f51f4184bad22267067de4cf4ef6beb00bc6d504a9d119d449e17a，记录exit0/signal null/stderr空。在受信realm与普通纯数据输入范围未发现静态阻断；没有重新执行测试、重算规则或梯度，所列来源和训练边界不变。
