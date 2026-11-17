# 立即获胜 PASS 的截断因果检查

## 结论

对冻结的三人 g15 局面，原生 BLACK PASS 合法、立即终局，离散面积 BLACK 21、WHITE 11、PURPLE 1，BLACK 唯一获胜。产品 source Worker 在原有 60 ms 检查窗口下返回 `[14,0]`；一个隔离诊断副本只将该 Worker 调用 PASS 检查的时钟固定为 0，其余决策参数不变，返回显式 PASS。原样 helper 返回 `null`，从原始源码提取的同一 helper 在固定时钟下返回 PASS；脚本时钟达到截止边界时返回 `null`。这个单变量对照支持：**本设备本次运行中，有效的立即获胜结果因检查窗口被丢弃**。

下表为三个互相独立的冷子进程，按 helper 顺序对同一完整状态分别计时，单位毫秒；分段测量独立于生产 helper，不改变实际 60 ms 预算。

| 步骤 | 第 1 次 | 第 2 次 | 第 3 次 |
|---|---:|---:|---:|
| 构造隔离引擎 | 0.72 | 0.96 | 0.74 |
| 保存状态 | 0.29 | 0.32 | 0.27 |
| 恢复状态 | 0.03 | 0.03 | 0.03 |
| `_hasValidMoves` | 3.84 | 3.70 | 3.97 |
| `skipTurn` | 0.18 | 0.16 | 0.14 |
| 原生 `_updateTerritories` | 89.89 | 89.94 | 91.50 |
| `getWinner` | 0.17 | 0.15 | 0.16 |

独立的原样 helper 调用总耗时 110.40 ms；真实 Worker 的固定时钟对照返回 PASS。三次原生计分单独超出 60 ms，说明它是最强的耗时解释。收据并未在同一次原样 helper 调用内部记录每次时钟读数，故不能宣称具体哪一次截止检查已被直接打点。一次执行不能代表所有机器、负载或后续构建。该检查属于产品决策路径的 source Worker 与 Node 环境，不是浏览器耗时或跨端验证。

状态恢复后：行动方 BLACK，`gameOver=false`，三个存活席位、无人认输、`consecutiveSkips=2`、classic 根、显式次序 BLACK → WHITE → PURPLE；`_hasValidMoves(BLACK)=true`。序列化协议不含 territory 修订字段，Worker 按既有路径恢复为 state revision 21、cache revision -1；原生计分后均为 21，面积和 `getWinner()` 一致。该证据排除了本次控制对照中的错误面积、座位/行动者不符与无合法落点守卫；并未证明所有其他状态没有这些问题。

诊断副本对行为的唯一修改是将 `canonicalTerminalWinningPass(engine, aiPlayer)` 改为 `canonicalTerminalWinningPass(engine, aiPlayer, () => 0)`。因 Node data URL 的相对引用限制，副本同时将原 Worker 相对模块 specifier 解析成等价的绝对 file URL，保留其原查询字符串以维持同一个模块和类身份；这只是运行隔离，不修改产品文件。原 Worker、转换后源码的 SHA-256 和准确的替换文本记录在 `winning-pass-causality.json`。固定时钟只用于因果诊断，不能据此忽略实际响应预算或直接作为产品修复。

## 与双人 004 局面的区别

完整合法前缀恢复后，004 的 BLACK 根状态 `consecutiveSkips=0`，存活两人，因而不满足“再 PASS 即可终局”的 helper 守卫。BLACK 实际 PASS 合法，之后仍未终局、`consecutiveSkips=1`，没有立即终局面积与赢家。原样和固定时钟的 helper 均返回 `null`。因此 004 中完全求解支持的非终局 PASS 强制胜局，需要沿 Minimax 的根动作和后续搜索另行诊断；它不能用这里的 60 ms 截断解释。

## 可重复回归与范围

原始输入 SHA-256 为 `26a611140eaa1f0234be57530274581e6ae5c1057db168971643549467332aff`；完整历史、状态、请求、回复、hash 与分段收据在配套 JSON 中。运行命令为 `node web/tools/diagnose-winning-pass-20261117.mjs`：各单元独立子进程，单元外限 8 秒、总门限 25 秒，本轮实际总耗时 3.43 秒。输出采用拒绝覆盖，原始逐单元记录位于 `working/tmp/ai-root-cause-20261117/winning-pass-causality/`；重复运行前应保留现有证据并使用新的输出位置。单个诊断可以通过 `--unit stages`、`--unit helper-actual`、`--unit helper-fixed-clock`、`--unit helper-expired-clock`、`--unit oracle-004`、`--unit actual` 或 `--unit fixed-clock` 运行。脚本要求 Worker 与三个依赖的源码哈希仍匹配首轮冻结版本；修复后拒绝将新代码误当成旧基线。

建议生产侧将现有 `now` 依赖以可测试方式暴露，保留真实规则和完整输入：用可控时钟与受控的原生计分完成点构造“明确完成了唯一获胜计分，但完成时超过旧 60 ms 检查”的确定性红测；再配套覆盖未完成/异常计分、平局、输局、无合法落点、历史和缓存不变，以及真实 Worker 的最终 RESULT。测试应依据最终产品对响应预算与精确已完成结果的契约确定预期，不能用固定时钟掩盖墙钟开销。本次只给出诊断和测试建议，没有修改产品代码，也未证明任何候选修复的强度或延迟。
