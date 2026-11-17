# 原生小盘终局参考：探索协议

本工具仅用于诊断，不生成训练标签。API 范围限定普通棋盘、双人、`territory-v3`、classic root-v1、无认输；其他人数、拓扑、多起点与其他规则直接拒绝。本轮扫描只使用 g5 三角棋盘。允许任意原生合法历史和行动顺序。独立引擎复制初始规则、起点、完整棋盘、逻辑边、历史哈希、当前行动者、连续跳过、根集、根配额、终局及计分缓存；源实例不参与试走。禁用 UI 回放快照的生成，但不禁用引擎自动跳过。终局强制调用原生面积计算，根行动者唯一领先、并列、落后分别计 +1、0、-1。

## API 与解释

```js
import { solveNativeTerminal } from './web/tools/native-terminal-oracle-20261117.mjs';
const result = solveNativeTerminal(engine, { timeMs: 100, maxNodes: 20000 });
```

使用引擎完整合法落点及主动 PASS，不调用 AI 排序、候选筛选或估值。双方依据实际 `currentPlayer` 执行零和 minimax；每个根动作单独以无穷全窗开始，仅终局 area 为叶值。无局面缓存，也无启发式截断。每个已完成根标 `status: "solved"` 并附精确 `outcome`；整体只有全部根完成才标 `solved` 并给总体 outcome。超时、节点数或调用栈上限标 `unknown`：未完成动作 `outcome: null`，不能当平局、最佳动作或终局值；已完整求解的其他根保留各自精确值。根枚举本身超时时 `rootActionsEnumerated: false`、`actions: []`。若源已终局，`terminal: true`，不虚构行动。异常会向调用者抛出，源实例始终不作搜索修改。

预算在原生同步调用前后检查，`nodes` 为进入递归的状态数，包括终局状态，不含根前的副本创建和枚举；单次不可中断的原生调用及状态恢复可能超过时间预算，`timeMs` 不是硬抢占墙钟期限。需要绝对墙钟边界的调用者必须另在子进程外设置超时。节点上限阻止进入额外节点，达到上限不会把截断节点当终局。

## 有界发现与输入恢复

固定扫描一次至多 120 个候选；每状态 50–200 ms 和单独节点上限。每个结果先写临时文件、再改名为 JSON；已存在的扫描目录拒绝覆盖，`.tmp` 为不完整写入，不能计作结果。随机前缀可能包括 PASS 和引擎自动跳过；过滤后的样本并非均匀或代表性对局。扫描设置了 90 秒的进程内停止检查，但同步原生操作无法被抢占；短批次的原始数据在本地临时目录，不能作为正式强度评估。例：

```powershell
node web/tools/native-terminal-oracle-20261117.mjs scan --out working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a --seed 20261117 --states 120 --time-ms 100 --max-nodes 20000 --min-ply 4 --max-ply 18 --max-branches 4
```

每条 JSON 的 `settings`、`prefix`、`timeline`、`state` 分别是建局参数、逐个显式行动及当时行动者、每步后的完整序列化状态和目标完整状态；`terminalTransitions` 记录落点分别用原生与故意抑制自动跳过执行后的状态差异，仅为根因候选，不是行动强弱证据。`inputSha256` 是 `JSON.stringify(state)` 的 SHA-256，`hashes` 是扫描代码、GameEngine、状态协议文件的 SHA-256，`command` 为当次参数。可直接把 `state` 作为产品 Worker 的 `serializedState`；重新构造实例推荐按 `prefix` 回放，并逐步断言行动者和落子成功，再检查 `serializeEngineState(engine)` 深度等于 `state`，不得根据步号简单交替行动者。

本轮摘要另见 `oracle-discovery-results.json`；原始搜索、轨迹和 `.tmp` 留在本地。输出值是待独立检查的探索结果，并非已经证明产品选错或最终验证。

## 三个候选的无剪枝交叉核验

随后对 004、012、086 逐步核验行动者、前缀、完整序列化状态与输入哈希，独立进行不剪枝、不缓存的终局 DFS，并对每个根与本工具的独立全窗结果比较。三例全部一致；完整树仅保存在本地临时目录，其哈希、最短等值对抗路径、终局面积、源码哈希和预算记录见 `oracle-crosscheck-results.json`。004 的黑方 `(2,1)` 为平，PASS 为胜；前者的一条最短等值对抗路径为白方依次 `(2,2)`、`(1,3)`、`(1,2)`、`(1,1)`，终局面积 7:7；后者白方 PASS，终局 6:5。多次白方行动由原生自动跳过产生。

交叉检查前发现副本构造会把默认起点标记为自定义，虽未改变实际起点或本轮规则值，却使状态序列化有差异；现已保留源实例的 `hasCustomInitialPositions` 和 `hasCustomInitialRoots`。四种标记组合的副本序列化和回放快照均通过检查。探索摘要保留当时旧源码的哈希，交叉核验收据记录修正后的源码哈希；不要将两者当作同一构建。三个状态的一致性不构成对其余探索状态的独立核验，也不构成产品 AI 失败证明。
