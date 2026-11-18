# Native 自对弈循环：Windows 工程恢复演练（2026-11-18）

**PASS_SCOPED，10/10 项；进程退出码 0。** 一代完整合成流程与五个实际强杀后的恢复结果一致。演练使用真实 Windows 外层及嵌套 supervisor、guardian 和 Job Object；生成、拟合和对战阶段均为轻量替身，不是实际模型恢复或棋力验证。

执行命令（仓库根目录，运行前检查 loop SHA-256；固定窗口截止 `1795034400277` 未改变）：

```powershell
$expected = '8F2445FD1BCE88EBCD53ACA8BDDDE3FEC9AD1E860B17BC618F9EA4F68A78F42A'
$actual = (Get-FileHash -Algorithm SHA256 -LiteralPath 'web/tools/run-native-selfplay-loop-v1.mjs').Hash
if ($actual -ne $expected) { throw "Frozen loop hash changed: $actual" }
node web/tools/verify-native-selfplay-loop-recovery-v1.mjs
exit $LASTEXITCODE
```

结果来自 Windows、Node v22.22.3 的 full 模式，命令 exit 0；自动上限不超过原有实验窗口。过程复制固定 loop 至 scratch 并在唯一锚点注入仅供测试的阻塞点；真实 supervisor/guardian 原样复制，builder/preparer、数据 worker、converter、merge、fit、dev arena 使用合成替身。涉及真实模型、搜索和 native prepare 的计算均未启动。

| 任务源码 | SHA-256 | 本次覆盖 |
|---|---|---|
| `web/tools/run-native-selfplay-loop-v1.mjs` | `8f2445fd1bce88ebcd53aca8bddde3fec9ad1e860b17bc618f9ea4f68a78f42a` | 复制并注入测试停点后执行循环逻辑 |
| `web/tools/verify-native-selfplay-loop-recovery-v1.mjs` | `808cbc1b323991c9de3ea11fd0c2aea7a5df0eda559ea603cbecdfe93f74f3c9` | 本次执行的演练程序 |
| `web/tools/prepare-native-generation-v1.mjs` | `463213c9bc7d29ee937bbc42b3cf65ed6a09919b939505306f5632333c02d22d` | 测试后源码快照；本次由替身代替，未运行生产实现 |
| `web/tools/merge-native-pv-replay-v1.mjs` | `e0f38a0c7027960b16c87b2f83ead257d6b1d2d957047ad1f108ea4e97670412` | 测试后源码快照；本次由替身代替，未运行生产实现 |

真实监督链源码哈希：`supervise-three-player-job.mjs` `b786735c9b8e4d87900116fe17f75f18b8e946c3aaaa0233576b9e2ae65452b6`；`supervise-ai-experiment-20261117.mjs` `c9aa523fdd126331060015470b327d59543f0ee38d5473c5712e5cb0d64cba2e`；`windows-job-guardian-20261117.ps1` `22d5070a7a106772768a5ea8ee231563f7b1d8b5206094d1d3ef93e9d3a3dd82`。

| Case | 演练结果 |
|---|---|
| clean | 一代正常完成；合成候选 SHA `693eca053b2dd6200e45fc4baacf851cf300f48e143c0ae029791a4f6d0b9a66`，合成评分 8/8，incumbent 2/2。 |
| data-progress | 数据单元持久化后强杀 outer；恢复结果与 clean 一致，记录 PID 54408、42660、46988 已退出。 |
| converter-partial | manifest 半写入时强杀；恢复使用新目录，原不完整目录保留，结果一致；PID 1760 已退出。 |
| fit-before-dev | 拟合单元完成、dev 前强杀，恢复结果一致；PID 57076 已退出。 |
| decision-before | 决策文件发布前强杀，恢复结果一致；PID 56972 已退出。 |
| decision-after | 决策文件发布后、更新 best 前强杀，恢复结果一致；PID 54976 已退出。 |
| PAUSE | 重复监督拒绝；子 worker PID 41900 已退出，未显式恢复时继续受阻，显式恢复后完成。 |
| STOP | 重复监督拒绝；子 worker PID 39916 已退出，未显式恢复时继续受阻，显式恢复后完成。 |
| source-drift | 已固定源码修改后恢复被拒绝，exit 78。 |
| committed-manifest-corrupt | 已提交 replay manifest 修改后恢复被拒绝，exit 78。 |

强杀和显式恢复后的合成数据、拟合和 dev worker 提交日志均逐项检查为无重复。PID 检查仅覆盖列明的实际进程及测试时点。该演练未验证真实模型的 optimizer/RNG 数值恢复、真实生产数据转换、棋力或产品准入。

原始收据：`working/tmp/native-loop-recovery-fLM5fm/recovery-report.json`；SHA-256 `c0bc2d4656fe2e3e211c31b9275a1ca517e242479952e5bbd194acd7fd92a0e4`。演练 scratch 保留在本地；本文件为紧凑证据，不包含原始运行树。
