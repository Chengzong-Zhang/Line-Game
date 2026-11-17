# Minimax 叶落子原生状态修复（2026-11-17）

原本普通 Minimax 在深度 1 的落子模拟中禁用原生自动跳过。固定合法前缀（seed 20261117，086）中，[2,2] 后原生强制跳过 WHITE、BLACK 连走，旧代码却留在 WHITE；随后 [0,4] 原生自动跳过终局，BLACK 离散面积 10:2、终局分 1000000，旧叶状态为非终局。仅将 Minimax 根和递归的落子改回原生转换，保留候选数、深度和预算。PASS 保持原生转换。004 的坏棋未因此被证明有相同根因。

## 对照与回归

`node web/web前端/tests/verify-native-leaf-transition-20261117.mjs`：原版在 [2,2] 的递归叶 actor 和连续跳过数对照失败；将同一测试根入口移到首位并加载原版副本时，[0,4] 自动终局对照也失败。修复版两入口均通过。测试独立合法重放前缀，比对完整序列化状态（包括历史和根集）、分数，覆盖递归和根入口、连续同人、自动终局、非终局、PASS 终局边界、v1/v2/v3 及正常和异常恢复。终局面积单独核对 10:2。根和递归入口均实际运行终局 getWinner 与面积缓存刷新，在正常返回和计分后注入异常两种情况下对比完整 _captureReplayState、replay 标志、territory 版本与缓存；自动跳过抛错也核对完整状态。root-v2 和 fixed-double 路径另由下列既有回归覆盖，并非声称该反例遍历了所有规则组合。

下列命令各自退出码均为 0：

```text
node web/web前端/tests/verify-minimax-voluntary-pass.mjs
node web/web前端/tests/verify-classic-minimax-complete-iterations.mjs
node web/web前端/tests/verify-minimax-defense.mjs
node web/web前端/tests/verify-root-action-ai.mjs
node web/web前端/tests/verify-multi-start-ai.mjs
node web/web前端/tests/verify-winning-pass-completion-20261117.mjs
```

## 同输入性能观察

本机 Node、固定 calibration-v1 的 seed-11017-ply-24，边长 11 的 66 点三角棋盘、双人、territory-v3、classic，直接 Minimax 深度 2，绝对截止 8000ms：先候选后基线，两者均完成深度 2、12 根、partial=false，均选 [2,7]、分数 -396.5，耗时分别 2910.9ms 与 2828.5ms。以上两次使用清理前候选源码 e4ea793c…；移除 Minimax 内未使用参数后，最终源码 ab0419d7… 对同状态、同 8000ms 预算单次复测 3142.8ms，完成深度 2、12 根、partial=false，同选 [2,7]、得分 -396.5。该清理只移除了原本默认 false 的私有参数和传参，Greedy 不变；各测量对应源码 hash 不混用。1000ms 单次对照：基线 4 根、候选 3 根，均深度未完成、partial=true。耗时为单次 CPU 样本，不证明普遍开销或手机、Worker 全链路时限，更不证明棋力。

可复核源码、状态 hash、统计和精确原始时间见 [LEAF-FIX.json](./LEAF-FIX.json)。原始局面、运行脚本与输出保存在被忽略的 `working/tmp/high-level-ai-20261117/leaf-fix/`；8000ms 基线复制原版源码，仅将两个 import 指向相同 checkout 的文件 URL，副本 hash 与原版不同；两者各自 hash 均在 JSON 中。未启动训练或发布。

## 剩余边界

Greedy 仍显式使用禁用自动跳过的捷径，并用启发式评分，面对相同终局可漏掉终局状态；本次不把它视为正确契约，也未修该路径。MCTS 落子调用原生转换。root-v2 和双人 diamond 的公开 Minimax 入口委派给独立的 RootModeSearch；本修改没有修改该实现。离线真机、实际 Worker 全链路延迟和强度尚未验证。

## 总控后续整合

源码和新增测试已提交为 `787db4d3`。最终字节另经原有 31 项 Node 回归全部通过，耗时 42.453 秒，收据见 `regressions-after-leaf-v1.json`。该批属于 Node 兼容回归，手机与总体棋力仍待验证。
