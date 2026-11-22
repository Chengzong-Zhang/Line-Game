# Native inference v3：浮点与 workspace 独立审查

审查快照：v3 SHA-256 `4474916f11161a13fb0ff05462fb413f3ae0b07e8d035be916805267a9b5925d`，v2 SHA-256 `b5d495908ea334c10771f9be08d47d551120ed166762aa6922bf102d2bb69378`。本审查只使用合成权重和输入，不运行真实模型或搜索，不修改作者代码。

空邻居时，v2 的均值是全 `+0`，关系线性层从 `+0` 累加。权重经构造时检查为有限 Float32；有限权重乘以 `+0` 只产生 `+0` 或 `-0`，逐项从 `+0` 开始累加得到 `+0`。v3 对每个通道保留 `updates[i][c] += 0`，因此也与 v2 的符号零加法一致；例如 `-0 + +0` 实际得到 `+0`，并非保留结果的负号。该推论依赖权重验证、普通纯数据和受信任 JS 运行环境，不适用于含 Infinity/NaN 的权重或修改内建算术语义的环境。

普通 JS 数组存储 Number，不引入 Float32 中间截断；各线性、邻居累计和池化循环维持原顺序。每次调用完整覆写初始 hidden、各层 updates、head/point/pass，复用前清零 mean 和 pooled；空邻居分支不读取旧 mean/message。返回的 logits 与 probabilities 是新数组，内部 workspace 不直接暴露。当前实现明确拒绝同一 reference 的重入并以 `finally` 解除 busy；这与 v2 在嵌套调用等非纯输入场景并非完全同一行为。

验证：

- `node web/tools/verify-native-policy-value-trained-inference-v3.mjs`：合成大小 5/11、空和非空关系、非法输入及返回结果寿命检查通过；比较使用 `deepStrictEqual`，包含 JS 对有符号零的区别。
- `node working/tmp/review-v3-workspace-exception-20261122.mjs`：合成中途已部分写入 workspace 后 getter 抛错、再次调用恢复、重入拒绝、±0 运算，以及最大有限和最小正非正规 Float32 权重/输入下的 v2/v3 比较通过。getter 用于故障注入，并不将带副作用的 getter 声称为支持的纯数据接口。

此前报告的 1403 条真实轨迹逐位 parity 与负面性能证据绑定的是更早的 Float64 workspace 版本，不能自动转移到本次普通数组加空邻居跳过版本。当前合成核验及代码推理不能证明真实轨迹全域等价、实际加速、棋力或产品准入；新版本仍需独立、同来源的真实数据 parity 和同预算性能测量。
