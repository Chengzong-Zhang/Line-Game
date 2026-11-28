# r3：减少无效候选展开与共享子问题

本分支候选已冻结供主任务整合，未修改生产 `GameEngine.js`。冻结版本对原生引擎的完整有序输出一致；它仍有一个已确认的诊断覆写回退问题，因此 **40e012 不能独立作为最终发布版本**。主任务负责整合修复与最终计时。

## 来源与范围

- 基线：`local_artifacts/territory-performance-20261022-r3/baseline/web/GameEngine.js`，SHA256 `b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0`。
- 冻结候选：`local_artifacts/territory-performance-20261022-r3/candidates/shared/GameEngine.js`，SHA256 `40e012770ea36741099b4a4db02b6ebea4419a5df3ef05639872a74e73f2164e`。
- 专项验证器：`web/web前端/tests/verify-territory-shared-r3.mjs`。
- 规则、v1、计分 `area`、`displayArea`、完整有序多边形、贪心平局顺序和 AI 预算均保持原契约。没有路径数量截断、估计面积替代或近似计算。

## 保留的优化与正确性理由

### 共享饱和路径计数

一个 raw 收紧计算中，同一源点的 BFS 前驱图与敌方障碍不变。饱和到 16 的路径数只决定是否值得计算包络界，不决定候选数量。计数 Map 随该 raw 的源点记录保存，供不同终点和后续收紧轮次复用。它不跨玩家、障碍图或 raw 调用共享；依赖缓存只保存裸 `dist/pred`，仍为每次 raw 创建私有 metadata。

### 分别继承 A/B 两侧的无效证明

剩余最短路前驱并集与已选后缀形成墙的上界。增加墙只能减少从边缘可达的水。如果友方节点在这个上界墙中仍被淹没，该侧的任何具体后代路径都不可能覆盖它。后代墙是祖先上界墙的子集，因此失败的侧可以沿递归继承；A/B 独立证明，不能因另一侧可能有效而反复计算失败侧。

生成器仍产出普通路径数组，数组没有额外可枚举属性。侧证明放在 raw 私有 context；消费者再与当前 incumbent 的可行侧相交，保持生成器暂停期间更新的约束。

### 有效领土的面积下界

每侧先取唯一整数顶点集合 `R = 固定墙 ∪ 全部友方节点`。任何有效领土至少包含 R。对前驱 DAG 顶点赋权：属于 R 权重为 0，否则为 1。动态规划求源点到当前顶点的最小累计权重 `minimumExtra`。

递归已经选出的终点到当前顶点后缀中，R 外的顶点数为 `suffixExtra`。剩余前驱路径的 BFS 距离严格下降，因此它与已选后缀除当前顶点外不重合。所有完成路径的面积下界为：

`R.size + suffixExtra + minimumExtra(current) - weight(current)`。

减去当前顶点的权重仅为避免双算。友方节点若在实际领土外，候选本就无效；加入 R 不会错误排除有效候选。固定墙、友点、路径的重合均按集合处理。

此界只在候选周长等于 incumbent 周长时启用。若下界大于或等于 incumbent 面积，该候选不可能严格改善，故允许跳过；更短周长的候选使用 `Infinity`，不能被面积界排掉。生成器每次递归读取当前限制。raw 内 incumbent 按 `(周长, 面积)` 字典序单调改善，因此已排除的分支以后也不会重新有效。

### raw 级相同墙去重

只把已经通过 cycle 检查的墙记入 Map；记录曾检查过的最短周长。原生 flood 的覆盖集合与友敌有效性只依赖墙集合，在同一 raw 中固定。重复墙若先前无效，后来仍无效；若先前因面积不优被拒绝，先前 incumbent 已不劣于它；若先前被接受，该轮最终 incumbent 也不劣于它。跨轮 incumbent 继续按 `(周长, 面积)` 单调改善，所以同墙、相同或更长周长不可能严格改善。若新路径周长更短，仍完整验证。

相同周长、相同面积不会覆盖 incumbent，因此最早赢家和完整多边形顺序保持。这个证明要求墙索引、墙键、cycle 判定与覆盖方法为原生且固定；有状态诊断覆写不能使用跨轮共享。

## 已确认的回退问题与整合要求

冻结 40e012 将墙 Map 对所有 `requireClosedRegion` 调用跨轮共享。旧 edge harness 实测 `_getCoveredPoints` 透明覆写下调用次数为 9，基线为 11，尽管最终返回结果一致。这是诊断可观察性的真实回归。

主任务已接收修复要求：仅原生安全路径跨轮共享 Map；诊断/子类覆写保留每轮新 Map。面积界还依赖 `_pointToIndex` 与原生索引映射一致；墙去重依赖 `_getWallSetKey`、`_hasBoundaryCycle`。应为新增优化建立相应原生守卫，同时保留旧基线对原有包络路径的覆写行为，不能因扩大守卫范围而改变旧诊断调用顺序。整合候选必须重新运行完整专项，最终 SHA 和结果以主任务的新收据为准。

## 验证结果

- `../shared-area/equivalence.json`：316 个局面、1,250 个完整有序领土、22 种几何、19,624 点索引、1,408 墙、101 次攻击、94 次清除、20 次终局与基线一致。
- `../shared-area-unit/side-inheritance.json`：36 组共享 context，210 个被排除侧逐一由原版完整 flood 确认；普通路径数组形状与静态顺序一致。
- `../shared-area-unit/area-bound.json`：800 组面积限制/墙/友点/前驱图组合。26,064 个被排除侧由原版完整 flood 确认无效或面积不优；7,428 个可改善 `(路径, 侧)` 的顺序完整保持。覆盖三角形、六边形、障碍、少量与大量路径、源等于终点、重复固定点和动态 incumbent 收紧。该 oracle 枚举完整路径并做原版 flood，没有复制面积 DP 递推。
- 冻结 40e012 的完整旧 edge harness：**FAIL**，如上所述；面积专项运行使用 `--area-only`，不能称为已通过该旧 harness。

复验命令：

```powershell
node --unhandled-rejections=strict 'web/web前端/tests/engine-perf-r3.mjs' --candidate 'local_artifacts/territory-performance-20261022-r3/candidates/shared/GameEngine.js' --label shared-area --verify
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-shared-r3.mjs' --candidate 'local_artifacts/territory-performance-20261022-r3/candidates/shared/GameEngine.js' --label shared-area-unit --area-only
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-shared-r3.mjs' --metrics --hard
```

验证整合版本时，替换 `--candidate` 并使用新 `--label`，去掉 `--area-only` 以同时运行冻结 edge harness。原始候选及完整轨迹保留于 `local_artifacts`。

## 操作计数与探索结果

`metrics-hard.json` 在六人、边长 15、72 步的固定分散局面中通过源码插桩计数。插桩在模块初始化前进行，原生引用捕获插桩方法，避免 monkey patch 关闭优化。插桩只加计数，不用于计时，两个完整领土结果相同。

| 操作 | 冻结基线 | 40e012 | 减少 |
| --- | ---: | ---: | ---: |
| 候选侧构造/验证入口 | 203,705 | 88,168 | 56.7% |
| 完整 flood 调用 | 174,248 | 125,128 | 28.2% |

已尝试但未将其宣称为独立性能成果：共享祖先并集 Map（内存与构造成本，未见稳定收益，已移除）；仅共享计数/继承侧（真实困难例候选数未减少）；仅跨轮墙去重（困难例 flood 仅从 174,248 降到 173,297）。面积下界是本分支实际减少候选展开的主要来源。

`../shared-area/complex.json` 的单次诊断值是基线 8,252.2 ms、候选 5,217.3 ms，完整结果一致。样本数仅 1、没有独立充分预热且环境可能受其他任务干扰，**不能作为正式加速比例**。最终性能采用主任务统一排期与冻结整合版本的配对计时。这里不声明网页帧率、小游戏真机表现或已上线。

## 整合版复验补记

主任务随后冻结整合候选 `local_artifacts/territory-performance-20261022-r3/candidates/integrated/GameEngine.js`，SHA256 `469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238`。以下命令退出码 0：

```powershell
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-shared-r3.mjs' --candidate 'local_artifacts/territory-performance-20261022-r3/candidates/integrated/GameEngine.js' --label integrated-shared-final
```

`../integrated-shared-final/` 保存本次证据。完整旧 edge harness 的 168 raw、243 路径比较、5 种实例覆写与 prototype 覆写全部通过，原故障 `_getCoveredPoints` 调用次数恢复为基线的 11。36 组侧继承与全部 800 组面积专项也通过，26,064 个排除证明与 7,428 个可改善有序对不变。

只读审阅确认整合版分开保留旧 `usePathEnvelope` 和新 `useSharedValidation` 守卫：新原生依赖不满足时，只关闭本轮增加的面积界、跨轮墙 Map、逐侧继承及 scalar 快路，旧包络短路顺序和少量路径分支恢复。新增原生守卫包含 `_pointToIndex`、`_getWallSetKey`、`_hasBoundaryCycle` 与 scalar helpers；无共享 context 时 helper 使用旧 A/B 短路语义，不消费新 metadata。相关兼容修复与本分支证明条件吻合。上述结论只绑定 469b9c 的本专项范围，最终统一差分与正式计时由主任务收据记录。
