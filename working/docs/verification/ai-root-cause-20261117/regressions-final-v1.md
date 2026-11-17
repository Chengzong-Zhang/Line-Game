# 最终 Node 串行回归及修正记录

最终 LF 源码第四次批次 `regressions-final-v4.json` 为 **31/31 通过**，无超时、未运行项或源码/测试哈希漂移；总耗时 40.204 秒。它覆盖原 13 项、精确末局、完成的获胜 PASS、Hard 路由矩阵、3 人和 4 人历史冻结 Worker、当前 4 人源 Worker、实际顺序、Minimax 完整迭代与攻防、Worker 预算、根动作截止及 model-free PASS。新增四个独立 Node Worker 开局请求覆盖双人 g7/g9 和 5/6 人 g5 source Hard；仅验证可用路由、返回动作合法、身份和输入状态保持，不是强度或全局时延验收。第三批 CRLF 字节版本的 `regressions-final-v3.json` 也保留为历史证据。

需要保留一个策略风险：本次 5 人和 6 人 g5 开局小样本都选择了合法主动 PASS，来源为 `completed-reply-resilience-comparisons`。本批没有求解其终局价值，不能断定 PASS 好或坏，也不能把这些样本的通过解释为策略质量通过。

完整命令为：

```text
python working/tools/verify-ai-root-cause-20261117.py --output working/docs/verification/ai-root-cause-20261117/regressions-final-v4.json
```

收据中的每项都有退出码、耗时、stdout/stderr 原始字节文件及其 SHA-256；第四批原始文件和单独收据位于 `working/tmp/ai-root-cause-20261117/regressions-final-v1-20261117T123823.972846Z/`，以 JSON 中实际路径为准。总上限和单项外限均为 120 秒；写入新证据拒绝覆盖。批次绑定基线 `c83d177dd38f262363a4c1c9347776a91a173b5e`，记录实际 HEAD，并核对基线是 HEAD 的祖先；收据还记录源码、测试和 runner hashes。当前无构建或产物验证；旧构建测试的真实产物检查没有被替换或降级。

## 保留的失败及修正

- 第一批 `regressions-final-v1.json`：26/27 通过。`verify-model-free-worker-pass.mjs` 尚未执行 PASS 行为就因静态版本正则失败：测试期待 `ModelFreeAI.js?v=20261025-room1`，而 c83 基线 `AIWorker.js` 已使用 `20261029-unified-r1`。基线 Worker 的 SHA-256 为 `a63a4d8e2fd7e4adbcd12ee09dbc965ceda9afe6d38adf0b06543b00249f5299`，基线旧测试为 `501136e6924eb1cfcc138a7713f8f24300767f1acca25f5899e9bb42dadda420`。修正测试的版本正则和报告中的缓存标记，保留旧退役路径拒绝断言及所有 PASS 行为断言；后续两批均通过该行为测试。
- 第二批 `regressions-final-v2.json`：原 27 项均通过，新增四个测试适配器在启动前报 `ReferenceError: require is not defined in ES module scope`。原因是 Node Worker 继承了测试主进程的 `--input-type=module`，四项没有进入产品 Worker。只在测试 Worker 构造处加入 `execArgv: []`，第三批四项均执行产品路径并通过；第二批原始错误与哈希未删除。

这是一组有限的 Node 合约与行为检查，不代表浏览器、微信设备、构建、训练、完整对局胜率或发布状态。浏览器证据另见 `native-browser-results.md`。
