# 5/6 人开局的 Hard 路由对照

固定相同完整序列化开局，分别调用旧冻结包和当前 source 入口的真实 Node Worker 线程；两种人数的两条路径都返回合法主动 PASS，来源均为 `completed-reply-resilience-comparisons`，各自都有最终 RESULT、`partial=false`。这一对固定样本中，PASS 并非当前路由切换后才出现；PASS 的最终对局价值仍未知。

| 人数与 g5 开局 | 输入 SHA-256 | 冻结包结果及墙钟 | 当前源码结果及墙钟 |
|---|---|---|---|
| 5 人 | `1892c5659b5a9ca739a4f6a511f627a43c874bdb4a5d6619d132e8943a353d90` | PASS，210 ms | PASS，224 ms |
| 6 人 | `c1491574cf55f74ad23afd651133c1534d68867ca4480f5a8eaa4f077f5c0da2` | PASS，213 ms | PASS，241 ms |

均为 `territory-v3`、默认顺序、`topN=1`、请求 3000 ms。墙钟包括线程启动到最终 RESULT，并非纯搜索耗时；两条路径分别启动各自线程，输入完整状态逐字节相同，检查了响应身份、动作合法及调用方状态不变。旧包与 source 的实现和依赖可能不同，因此这不是严格的单因素策略对照；单次样本同动作不能证明整体策略或强度等价，也不能证明性能差异。

完整请求、状态和 Worker 消息位于 `working/tmp/ai-root-cause-20261117/hard-opening-route-comparison/`，紧凑数据与相关源码 hashes 在 `hard-opening-route-comparison.json`。实际运行入口为 `node working/tmp/ai-root-cause-20261117/hard-opening-route-comparison.mjs`，该临时脚本 SHA-256 为 `51a90ef123234e2a8ce3dc6c43c42b395ed87d1f90d93f80f49f67c71b036181`；输出目录和收据均拒绝覆盖。4 个请求总计约 975 ms，不含 Node 进程启动；覆盖仅限这两个开局，不是浏览器、完整对局或胜率证据。
