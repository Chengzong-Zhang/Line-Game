# 浏览器中的原生反例与应用回归

使用隔离的 Chrome 157.0.8103.78、真实 module Worker、同一候选源码完成三个反例检查，三项通过。组件页面只装载真实 `GameController`、规则引擎和 Worker 工厂，不挂完整 Vue 应用；不能把这些反例说成已经通过完整 App 调度。三项均先按各自完整合法前缀逐行动方重放，再核对完整序列化状态；Worker 前后输入和引擎状态不变，最终 RESULT 通过请求身份校验，然后执行真实 `GameController.skipTurn()`。没有把 PROGRESS 当作最终结果。

| 反例 | 实际 Worker 路由 | 最终结果及控制器执行 |
|---|---|---|
| 双人 004，g5，Minimax depth 2 | `ordinary` → `AIWorker.js` | 返回显式 PASS；BLACK 跳过后 WHITE 行动、连续跳过数为 1，尚未终局。精确末局搜索完整，基线值 0、PASS 值 1；没有伪造一场后续完整对局。 |
| 三人 02，g15，显式顺序 | `native-hard-source-turn-order` → `MultiplayerHardWorkerEntry.js` | 返回显式 PASS；控制器执行后 BLACK 以离散面积 21:11:1 获胜。 |
| 三人 02，g15，默认顺序 | `native-hard-source` → `MultiplayerHardWorkerEntry.js` | 根据同一前缀独立构建隐式顺序状态并返回显式 PASS；控制器执行后 BLACK 以 21:11:1 获胜。 |

三种输入 SHA-256 分别为 `6dfd196a31c1704f34dd4972ca17d1976a9aafb3d4b00d90d1573c73162f139d`、`26a611140eaa1f0234be57530274581e6ae5c1057db168971643549467332aff`、`a2c20a3435fbb937681c226d64f3e754c3be46b23154ba3db5f70a56034b8b50`。隐式顺序状态单独重放并包含不同历史身份，没有把两种完整状态视为相同。三个请求均为 `topN=5`、3000 ms；004 完成 Minimax depth 2，末局搜索约 46 ms。它是这次环境下的单次有界测量，不代表所有设备都可在相同时间完成。

随后在完整 Vue 页面运行既有六例：1440 和 390 宽度下各一组受控空结果与显式 PASS，共四例；另有普通双人 Minimax 和三人 Hard 的真实 Worker 走到实际应用动作两例。六例全部通过，两个真实动作均被应用接收。三人真实对局的日志标记 `decisionSource=fallback`、`fallbackKind=base-policy`、基础策略完成，不能将该动作描述为深度搜索获胜或棋力改善。全 Vue 六例验证的是普通启动/结果处理，并非上面三个固定反例在完整 App 中的执行。

两份收据的 `AIWorker.js` SHA-256 均为 `136bdef4baeb777bf4daa27f9212b197635dfe0403c0a1c2e45139c12ecb1045`。浏览器组件测试约 3.6 秒，Vue 六例约 13.1 秒；未发现非预期页面错误。源文件、依赖及实际提供的资产 hash、输入、最终 RESULT 和状态记录在 `native-browser-results.json` 与 `native-browser-results-ui.json`，截图留在 `working/tmp/ai-root-cause-20261117/browser/`。

组件检查命令：`node web/tools/verify-ai-native-browser-20261117.mjs`。输出采用拒绝覆盖；复跑可用 `--output` 指定新的收据路径，截图自动放在对应名称的本地临时子目录。Vue 检查使用旧脚本在 `working/tmp/ai-root-cause-20261117/browser/legacy-ui/legacy-ui-runner.mjs` 的临时副本，并指定新的 `--output`。对照原脚本仅将 Playwright 引用改为相同文件的绝对 URL、固定项目根、将截图目录迁至本次 scratch，并将总体截止时间从 88 秒缩至 70 秒；测试逻辑未改，旧截图和旧收据未覆盖。

## 最终 LF 源码复验

在源码字节按 LF 归一化后重新运行，三个真实 Chrome Worker + GameController 组件反例仍全部通过，耗时 2.635 秒；完整 Vue 的四个受控场景和两个真实 AI 动作也全部通过，耗时 11.571 秒。双人 004 在完整精确末局比较后输出 PASS，控制器执行后 WHITE 行动、尚未终局；三人显式和隐式顺序的 Hard Worker 均输出 PASS，控制器结算均为 BLACK 21、WHITE 11、PURPLE 1。两个真实 Vue 动作均被应用接收；其中三人 Hard 使用完成的 `base-policy` fallback，应保留此标记。

最终 `AIWorker.js`、`ExactEndgame.js`、`LocalAIWorkerFactory.js` 的 SHA-256 分别为 `cb0589c6f1eeb49814ed00a5cd439c12d00a2282cfb76050f0795f17c3e58d61`、`aec4f7444bed85d3b0612adbf158416ed044df4b50aba27febf56acff5507463`、`edbe13ab74c0a98369c3a26ac9879f351f5e8eb123e779de0bab689c152f259e`。组件收据见 `native-browser-results-final.compact.json`，原始完整状态和消息按原字节归档到 `working/tmp/ai-root-cause-20261117/evidence-raw/native-browser-results-final.json`，SHA-256 为 `d2ef3401c80fc5754cb15a4a96a176b024f06214669c4e67558bc8fe5ce7341d`；Vue 收据见 `native-browser-results-final-ui.compact.json`，其原始归档 SHA-256 为 `20cce5088310485e764ce9933598ad088b711195975c6fba2105a6600f52c86e`。归档使用既定压缩工具校验原始字节，不覆盖此前收据和截图。
