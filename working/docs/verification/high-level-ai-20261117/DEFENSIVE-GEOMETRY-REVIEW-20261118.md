# Defensive teacher 边几何缓存：独立静态审查

本审查只读取源码和已有短诊断记录，没有运行教师、CPU 测试、训练或模型。审阅快照：`GameEngine.js` SHA-256 `ef2cba5ab7abad06d895ef0b243249cb1ecfb41c670c27dd0baa914f1707aeb4`；`MultiplayerNativeGeometry.js` `d44282472047387b682e5cb51ff19b0744f2cf3b2aabc3d4ea5079ad7b5d6c66`；`DefensiveReplyCoverage.js` `b4e8e976814ca0d112543de957381c027686d03cdf3a4ba51a2d8a74528d7de9`；teacher `c86e350ab406bf6f759e1b15f8fed398dbe31de8d58791556ede0e8f430d1b16`；当前诊断脚本 `a5ecc809a04e6e4222c151c568e6a3f45355e24fa19782fb626bcb74d26ee01b`。

## 源码判断

在**普通坐标棋盘、单根保持不变、棋盘有效点集合保持不变**的原生 clone 上，候选只缓存 edge key 对应的几何点列表，未缓存当前占点、边集合、history 或连通分量。每次仍读取当前 `grid` 与 `edges`；边清理和 BFS 的迭代顺序、连通边加入返回集合的顺序与原方法一致。原始实现的 `_getState(point)` 也是 `grid.get(pointKey(point))`，所以有效坐标下候选的直接 `grid.get(key)` 对应原操作。`saveState/restoreState` 会替换 grid、edge set 和 history，但这些不是缓存值；固定几何条件下跨分支复用几何并不依赖上一个棋局占点。缓存容量溢出只淘汰坐标并在下次重新计算。

原方法以 `_getRoots(opponent)` 中仍为该方节点的所有根开始；候选从 `_getInitialPosition(opponent)` 开始。诊断的 source 与 clone 双边 guard 要求 classic/root-v1、每席只有一个根且等于各自 initialPosition、两侧席位和根相同，因此在这些前提下根选择一致。若初始根已被消除，两者都返回空集合，且均在返回前**不清理**已有断边；若线点被切断，两者均在根存在时先按当前网格清理边。显式自定义初始位置和显式单初始根由现有 clone 依据 `hasCustomInitialPositions`/`hasCustomInitialRoots` 传入；只要两侧一致通过 guard，可按当前实现使用，不应因为坐标非默认而把它们静默改为默认根。

## 需要保留的边界

1. **当前 guard 没有完整保护几何不可变性。** `getLinePoints` 调用的原生 `isValidPosition` 实际依赖 `positionKeys`；缓存 guard 检查 `validPositions` 引用、大小/形状和方法身份，却不检查 `positionKeys`。例如缓存一条含内部点的边后，在不改 `validPositions` 的情况下从 `positionKeys` 移除该点、再改变该点占位：原生重新计算线点时不再检查它，缓存仍检查旧点，可能给出不同清边结果。正常 `GameEngine` 搜索与 restore 只在构造时填充 `positionKeys`，当前源码未见搜索中更改，因此这是隔离原生 clone 的**必要使用前提**，不是已观察的正常搜索回归。只比对 Set 引用也不能发现原地更改；不能声称现有 guard 本身检测了所有几何漂移。
2. 安装函数遇到被覆盖的原生方法会抛错，不是自动返回 fallback。拟集成时应在安装前对明确不兼容对象选择原实现；搜索中出现几何契约异常应停止并保留证据，不能吞错后签发标签。
3. 诊断的单根 guard 没有限制人数、棋盘形状或 rulesVersion；classic/root-v1 的多人、菱形等也可能被安装。现有完整根向量证据局限于一个 g5 和待完成的一个 g11，不能推广到所有变体。建议先仅对已验证产品域安装，其余保留原方法；扩域时针对目标人数、形状、根与历史分别验证。
4. **root-v2 不能被退化。** Teacher 和 reply-coverage 现有入口均在调用 clone 前拒绝非 classic/root-v1，产品其他路径应继续原样。既有导出的 `nativeReplySearchEngine` 构造时并未传入 rootMode/rootRulesVersion；对默认 fixed-double 直接调用，clone 可能保留两根却仍标记 classic/root-v1，显式多根构造还可能被拒绝。这是既有 helper 的作用域限制，不是本缓存新引入的已证回归。当前诊断仅检查 `installIfSafe(multi,multi)` 回退，没有证明该 helper 是 root-v2 通用 clone；不要扩大其使用范围或据此声称 root-v2 已被保留。

## 现有验证与后续条件

已有 `defensive-geometry-TOWi8Q/result.json` 记录 8 个 g11 状态各 200-node 的 ABBA 搜索摘要一致，全部仍为不完整搜索；一个 g5 完成搜索的完整根值和 target 一致，另检查了单一占点/edge set 改变后恢复以及 root-v2 安装拒绝。该旧结果记录的诊断脚本 SHA 为 `2d0e958a3b60b6411cf9810d311ce91a2c94dcb60e58cf9ddeafde068a9ce50b`，与当前脚本不同。小前缀计时不能预测完整搜索速度或真实数据产率。

若正在进行的 full-g11 同源完整根向量对照及现有 teacher 回归通过，可作为**在上述固定几何、原生 clone、单根且已验证产品域内条件安装**的依据，保留非适用情况原生 fallback；仍不构成所有状态的等效性证明。必要补充回归应覆盖：实际 root 消失时空集合及不清边；切线后 edge 集改变及 save/restore 再生；自定义初始位置、仅自定义单根及 source/clone 根不一致；root-v2 在原入口保持拒绝且不得改写其他产品路径；含 PASS、superko/history 和重复恢复的 native 对照。其他人数或形状若启用缓存，必须针对该扩域单独验证。

当前 full-g11 结果未在本审查中取得；旧档案中 signed zero 差异仅是 JSON 无法保留 `-0` 的表示问题，代码仅对归档比较归一化，不能据此忽略其他数值差异。实际产品规则标签产率、耗时和强度仍须新版本独立测量；不应从 200-node 前缀的相对耗时承诺八小时产率。

## 后续接入 diff 的静态复核

审阅时 `DefensiveReplyCoverage.js` SHA-256 `ef11846ceaf3c552a02f3a8cf609f2b19fc97b345be39e3d22cebec3582ef153`、`DefensiveTrainingTeacher.js` `0aba627c8216c8bbe372ba52a41d9bb8bceb0a4b4c5e758f9b387fbb146721da`、接入回归 `6bd51540086d796f40e3fc2ea263232d70188651de2f4eab93417671e9661789`。Teacher 显式传 `valueGeometry: true`，独立 coverage 默认仍为 false；仅新建 clone 在 g11、双人、triangle、territory-v3、classic/root-v1、source/clone 各席单根匹配且方法原生时安装。保护规则未被限制，因此 symmetric-v1 和产品 duel 均在此结构域内；回归设计有 symmetric 前缀，完整产品 duel 结果仍以正在执行的实际回执为准。

每次动态 guard 检查 `positionKeys` 引用和大小、固定元数据、两个席位与根坐标；没有扫描 66 个点或整个 Set。它不能发现同大小的原地 Set 改动，但 value search 使用的私有 clone 以固定几何为前提，当前原生搜索/恢复路径未见该修改；不应据此要求额外通用框架。其检查会产生少量每次调用的常数操作，实际性能要以完整同输入测量为准。新增回归设计覆盖自定义位置/单根、缺根保边、断边与恢复、PASS/history、非目标域回退、root-v2 拒绝、大小/根漂移，以及完整 g11 根值对照；本次未运行这些测试。
