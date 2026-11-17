# 证据与本地原始记录

冻结验收与参考协议保留原文。完整原生状态、逐步消息、探针轨迹及截图位于本地忽略目录 `working/tmp/ai-root-cause-20261117/`。完整 JSON 收据已逐字节归档到其中的 `evidence-raw/`，归档前后 SHA-256 一致。

以 `.compact.json` 结尾的文件为可分享派生收据。外层记录原路径、原始字节数、原始 SHA-256 和本地归档路径，`evidence` 保存动作、胜平负、阶段、计时和局级结果。完整状态及消息序列以内容摘要指向原始记录，少量短前缀用于固定反例复现。

早期报告中的以下原始文件名，在当前目录对应同名的 `.compact.json` 派生文件。

- `native-tactics-results.json` 与 `native-tactics-results-round2.json`
- `winning-pass-causality.json` 与 `leaf-causality.json`
- `native-browser-results.json` 与 `native-browser-results-ui.json`
- `paired-validation-summary-v1.json` 与 `paired-validation-summary-v2.json`
- `paired-validation-depths-v2.json`
- `paired-validation-summary-v3.json` 与 `paired-validation-depths-v3.json`
- `native-browser-results-final.json` 与 `native-browser-results-final-ui.json`

`paired-validation-holdout-v1.json` 保存原冻结参数、48 个输入文件 SHA 和每根参考胜平负，原始局面在本地。早期路由回归和配对 v1/v2 绑定中间字节版本。最终源码按仓库规定统一 LF 行尾，原字节保存于 `source-snapshots/`，转换事件见 `source-line-endings.json`。配对 v3、最终浏览器和 `regressions-final-v4.json` 重新绑定 Git 文件字节。后续配对脚本的 v3 命名空间及 runner 祖先检查修正具有各自独立源码身份。

归档工具为 `working/tools/compact-ai-root-cause-20261117.py`。它先独占写入本地原始副本，核对 SHA，写出新派生文件后才移除原始位置。重复目标会拒绝执行。后续复跑应使用新的输出路径。

七个新诊断脚本在实测后使用 `prettier@3.6.2` 统一可读格式，语法检查通过。原执行源码逐字节保存于 `source-snapshots/`，原始与整理后 SHA 见 `tool-formatting.json`。收据中的执行脚本 SHA 指向归档版本，产品源码及已提交测试未参与此次格式整理。
