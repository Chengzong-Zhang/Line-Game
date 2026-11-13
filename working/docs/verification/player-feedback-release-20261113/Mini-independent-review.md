# Mini 导入与持久状态独立核查

## 结论

逐段只读核对 `app.js`、`session.js`、`storage.js`、`library.js`、`state.js`、`scheduler.js`、`worker-runtime.js` 和 `workers/index.js`。发现一项可复现的原生棋谱终态哈希漏验，主控已修复，同一最小输入现在返回 `TOPOLOGY_STATE_MISMATCH`。最终源码哈希与修复前后结果保存在 `Mini-independent-review.json`。

其余已读路径未发现新的确定阻断。范围包括 scheduler 对实例、代际、请求 ID 与完整 context 的匹配，计算结果 WeakMap 授权，冷存档/棋谱库异步重验，完整源谱导出时的内容及会话身份绑定，落子/悔棋/变招清除原始源谱，以及取消、epoch 变化和未知运行错误下的写入保护。后续共享历史池保留每个检查点的完整 Superko 集合索引，预算计入共享池、几何、当前引擎和检查点。

## 修复的最小反例

1. 用 4×4 环面创建空动作的原生 `lifeline-topology-engine` 棋谱。
2. 删除 `finalState.topologyState`，将 `finalState.stateHash` 改为全零 SHA256。
3. 通过实际 `createTaskRuntime()` 执行 `IMPORT_REPLAY`。

修复前输入被接受，提供的全零哈希与计算得到的 `a8d85bf156c9bfb8382aae16ebd4f6d33132902146a4002a79f5ae9e5422787b` 不同。`checkTopologyState` 在缺快照时提前返回，跳过了提供哈希的比较。修复后该分支先比较提供哈希，再允许返回重建状态。

## 普通多人 PASS 专项

原全套 757 项中，固定 rawPASS V3 探针在 WHITE/17 与 WHITE/21 出现墙钟敏感失败。未修改前的隔离运行 10/10 通过。另次并行负载下，自然 Easy/17 也遇到真实 proof budget 耗尽。

`pass-discipline-v3.test.mjs` 的固定 rawPASS 探针改用每次读取前进 0.01 ms 的测试单调时钟，继续严格要求原落点 `[4,7]`、完整结构证书、面积增长及全部状态恢复。新增每次读取前进 250 ms 的预算耗尽探针，要求保留显式 PASS、无 witness、`complete=false` 及完整原状态。

自然 Easy/Hard 路由保留真实时钟。只有回执明确为 `incomplete`、原因为 `proof-budget-exhausted-no-safety-claim`、无 witness 且完整状态一致时，测试接受预算耗尽后的显式 PASS。自然落子的原安全增长断言全部保留。产品预算与策略源码保持本轮已核对的版本。修改后隔离专项 11/11 通过，约 9.5 s。

```powershell
node --test wechat/minigame/tests/pass-discipline-v3.test.mjs
```

真实时限耗尽后保留 PASS 是现有体验限制。耗尽回执只证明该失败分支保持完整状态，安全增长仍由完整 witness 支持。
