# 原生 value 引导搜索：隔离原型与工程证据

2026-11-18。隔离原生 PUCT 和正常 trained JS reference 的纯 evaluator 适配器已有实现，三个有界 Node fixture 通过；**没有使用拟合过的 C 模型、没有运行 Torch、没有新棋力结果或产品接入。** 这些是新的低成本开发回归，没有续跑已结束的首夜训练/评估。

`searchNativePolicyValue` 保留完整原生状态和历史，全部合法根含 PASS。一次simulation的 W/N统一以根行动方为视角；选边的Q符号由节点实际actor决定，非终局预测也按实际actor换到根视角，自动跳过导致同人继续时不机械翻号。自然终局WDL与网络预测叶分别计数；模拟和最终deadline复核都通过后才提交visits、W及限制计数。没有完成访问时明确返回prior或合法根fallback，不伪造访问量。

前置一步终局proof有独立上限并计入总合作式预算，有已核+1根时可直接选择；未声称唯一最优。其他叶使用带actor/state hash/legal mask的同步 `NETWORK_PREDICTION`。模型value即使等于±1也只是预测，不能当终局证明。输出始终 `policy_mask=false`、`policy_target=null`、`runtime_admitted=false`，搜索访问不直接成为合格产品训练标签。

adapter从已pin的正常trained JS参考派生原生17维动作特征和observation，再计算预测。特征派生可合法刷新cache，因此适配器在返回/异常时恢复完整replay、BFS及临时字段；搜索另用隔离引擎并拒绝规则/cache被callback改变。它不认证模型拟合来源或强度。此次adapter测试的权重是明确合成的非零value数学fixture，封套中的seal仅占位，不是训练成果。

| 验证 | 实际结果 | 支持的结论 |
|---|---|---|
| `node web/web前端/tests/verify-native-policy-value-search-v1.mjs` | exit0，393ms | mock预测、真实同人自动skip、自然双PASS、已观察七步g11即时胜、迟到不提交、非法callback/Promise/cache变化和输入恢复的有界反例 |
| `node web/web前端/tests/verify-native-policy-value-search-evaluator-v1.mjs` | exit0，262ms | 合成非零JS权重→真实g5特征→纯callback→一次PUCT；异常也恢复；非真实模型数值或强度 |
| `node web/web前端/tests/verify-native-policy-value-search-tree-v1.mjs` | exit0；配对重验193ms | 构造的g5两ply对手分支，四次simulation中WHITE优先更低的BLACK价值，而非让双方替根玩家最大化 |

最后一项另做有界mutation检查：仅在本地副本把 `(node.actor === rootActor ? q : -q)` 改为 `q`，其余import重定向到原拥有模块。原fixture exit0，故障副本exit1/AssertionError，证明该反例能检测对手节点方向错误；它不是声称现有产品曾有这一bug。原始source不修改，副本及详细stderr留本地。精确命令/哈希/结果见 [两项收据](NATIVE-PV-SEARCH-ENGINEERING-20261118.json) 与 [mutation配对收据](NATIVE-PV-SEARCH-MUTATION-20261118.json)，独立静态范围见 [复核报告](NATIVE-PV-SEARCH-STATIC-REVIEW-20261118.md)。

这没有完成树正确性的普适证明、代表性g11成本校准、正常trained CPU/CUDA数值、实际模型搜索消融、搜索target资格或棋力验收。timeMs是合作式，单个原生操作/回调可能超出，未来实际请求还需外部Worker硬截止、当前状态结果复验与端到端十秒计时；Node-only原型不能直接当手机离线实现。C训练/恢复的新小窗口仍待用户决定，policy/value的实际训练和独立对手/真人验证仍未完成。
