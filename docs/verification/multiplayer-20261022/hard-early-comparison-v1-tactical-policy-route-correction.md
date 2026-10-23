# size9 Hard 回应策略绑定勘误

2026-10-24。**STATIC_ROUTE_ERRATUM_AND_V2_SCALAR_RECALCULATION_NOT_EXECUTED**。
旧草案、旧静审和旧清单原字节保留。本文件只追加勘误，没有运行游戏、特征提取、搜索、转换或计时。

已有 WHITE 回应草案的 V1 点积本身有明确身份，但把它解释成当前源码默认 size9 Hard 主搜索的回应策略，是实质性的绑定错误。**当前源码默认 size9 路由采用 V2 权重**；本轮没有观察实际加载或运行的请求。新计算仍预测 WHITE 选择 `(2,0)`；相同动作不能消除原绑定错误。

## 实际源码路径

`threePlayerModelIdForBoard(9)` 命中 `[5,7,9]`，返回 `three-player-search-v4-round12`。`prepareHardResources` 经 `loadThreePlayerRuntime` 加载并校验 V4 文件。`ThreePlayerSearchAI` 有 `base`，所以资源层传出的 `medium.policySpec` 是整个 V4 `spec`，不是 V1。

`createHardRuntimeV2` 的主搜索使用 `basePolicy: medium.policySpec` 和 `responsePolicies: [medium.policySpec]`。Rollout 的线性评分只读取顶层 `weights/temperature`。V4 顶层的 16 个权重、特征顺序和温度与 `three-player-policy-v2` 相同，与 V1 不同。旧 `createMediumRuntime` 路径也返回相同的 V4 spec。

V1 出现在另一个阶段：V4 fallback 使用线性前三个根，分别按 V1、V2 对手策略续行至多 12 步，再比较。这不能把 V1 认作 Hard 主搜索的唯一回应策略。V4/V2 文件仍标记 `territory-v2`；当前路由接受 V3 并沿用其参数，不代表重新训练或重新取得资格。源码中的 modelInfo 资格标签只是本轮读取的元数据，没有在这里被验证为新规则下通过。

当前源码默认 size15 三人路由仍使用 V1。本次勘误不改变另外八份 size15 请求 screen 的策略。

## 原 14 行手写特征的新 V2 点积

只读取旧冻结草案中的 14 行精确分子、共同分母和当前 V4 顶层权重，逐行做 16 项双精度点积。没有生成游戏候选，没有调用游戏模块或评分函数。完整文件身份、输入指针和运算来源保存在配套 JSON。

| WHITE 回应 | V2 线性分数 |
| --- | ---: |
| (0,2) | -1.7367710533374332 |
| (0,3) | -1.9993787249406532 |
| (0,4) | -2.2619863965438727 |
| (0,5) | -2.5245940681470924 |
| (0,6) | -2.517315454154166 |
| (0,7) | -3.0498094113535323 |
| **(2,0)** | **1.5844363500908147** |
| (2,1) | -1.8301533578920872 |
| (2,2) | -1.9607877619463006 |
| (2,3) | -2.243551293487111 |
| (2,4) | -2.5263148250279217 |
| (2,5) | -2.95687835789165 |
| (1,6) | -2.9294438839611328 |
| (3,5) | -3.1090074853782474 |

切点 `(2,0)` 唯一最大，领先次名 `(0,2)` 约 **3.3212074034**。这个预测以旧手写合法域和特征符合原生执行、以及完整回应枚举能在截止前完成为条件。它不是已观察到的 AI 行动。旧静审的逐坐标支配证明利用 V1 的权重符号；V2 符号不同，本勘误不复用那个证明。

## 对旧材料的适用范围

- `hard-early-comparison-v1-tactical-policy-draft.json/.md`：保留其明确命名的 V1 计算；其中把该表连到当前 size9 Hard 实际回应路径的解释由本勘误替代。
- `hard-early-comparison-v1-tactical-domain-static-review.json`：手工几何、特征与 V1 支配证明仍限定在其原范围。它未绑定 HardResources、路由表和 V4/V2 资产，不能作为实际 size9 路由已核对的证据。
- `hard-early-comparison-v1-screen-preparation.md`：战术段落中的 3.8895103525 / 0.8464203547 是历史 V1 分数，不能标作当前 size9 主策略分数。另行规定的 size15 线性 fallback 请求分析不受这项 size9 路由勘误改变。
- `hard-early-comparison-v1-screen-inputs.json`：旧字节清单继续有效，但保存文件身份不等于认证其路由解释。新勘误另存，不回写旧清单。

## fallback anchor 与后续边界

当前源码默认 size9 请求的 fallback 是 `interruptible-original-v4`。只有线性枚举完成后，`fullRanking` 才保存完整线性排名；未完成时它为 `null`。实际返回动作可能被完成的 V4 比较改序，主搜索的 anchor 取实际返回动作。因此不能从纯线性首名、V1 回应表或本次 V2 点积推定 BLACK anchor。若 fallback 已耗尽共同截止时间，甚至不会进入 h0。

本文件只修正 G 后 WHITE 第一步的策略身份与有条件预测。完整 BLACK 根选择、实际 V4 anchor、原生执行、真正的 12/24 步后续策略及独立远端威胁仍未据此建立。h0 使用另一组基于图指标的非终局估值，其完整选择须另行分析。**TACTICAL_ADOPTION_UNADMITTED / NOT_RUN** 保持不变。
