# 合格教师 campaign：真实在途控制有界验证

2026-11-18，Windows。总控执行 `node web/tools/verify-defensive-campaign-inflight-20261118.mjs`，结果 **PASS / 退出码 0**；脚本记录墙钟 40.503 秒，外层工具记录 40.8109628 秒。fixture 根为 `working/tmp/defensive-campaign-inflight-IA9hbs`。这是受监督的有界恢复演练，不是正式采样、拟合或产品强度评估。

原始 [`inflight-evidence.json`](../../../tmp/defensive-campaign-inflight-IA9hbs/inflight-evidence.json) 的 SHA-256 为 `331e15d30b72cca8b3ec89e736f6c240d82a5d1388e477fc2a29b96c990c9272`。同目录 [机器可读汇总](DATA-CAMPAIGN-INFLIGHT-VALIDATION-20261118.json) 逐例保留 job/plan/input hash、worker launch/exit receipt hash、监督器事件、完整 worker 命令、PID 与 Windows 创建时间、CPU 数值和中断后的状态；本报告生成时源码 hash 均与运行前记录一致。

## 在途证据与控制结果

三个案例都用原 campaign、原 defensive producer、真实 Windows Job Object guardian 和同一个真实双人 g11 非终局状态；规则为三角盘、territory-v3、classic、`duel-first-unprotected-v1`，当前行动方 BLACK。这个状态来自旧产品校准的 `validation-left-diagonal`，当时**没有生成标签**；不是重复计算旧已完成产品标签。本次只读复核旧输入 SHA-256 `1548987851b3ad4fc9992c9c5194b5711e8a39397868e05cf024e06f31a6756b`、局面 SHA-256 `7fe7c4da009a974d4d2adc9091a8c2d5a089aef125d1c55dedc5862a40bc2f9a`；旧 checkpoint 中唯一已完成的 `train-left-root` 文件仍为 `cbefd88543d2b9e252cb2b2baea6194d7856ae97496bf44a7b482de600d96340`。

控制前都核对了 campaign 的 active 索引、进度、真实 shard 输入、producer lease 端口、worker launch identity 与实际进程命令行；同一 PID 在两次采样中的 Windows 创建时间一致，并在约一秒采样窗口内产生如下 CPU 时间增量。表中创建时间为 Windows FILETIME 字符串，不应只凭 PID 识别进程。

| 控制 | active 索引 / 已提交数 | worker PID / 创建时间 | CPU 增量 | 监督器结果 |
| --- | --- | --- | ---: | --- |
| STOP | 0 / 0 | `9336` / `134394220126090389` | 1203.125 ms | `STOPPED` / 75 |
| PAUSE | 1 / 1 | `6560` / `134394220189731315` | 1203.125 ms | `PAUSED` / 75 |
| PAUSE 后显式恢复，再 STOP | 1 / 1 | `57088` / `134394220255923778` | 1171.875 ms | `STOPPED` / 75 |
| 实际绝对截止 | 0 / 0 | `8896` / `134394220318611433` | 1203.125 ms | `BUDGET_EXHAUSTED` / 75 |

以上证明在对应采样窗口中，同一 worker 实例在真实 g11 活动 shard 中消耗 CPU，且当时没有该 g11 样本或 incomplete 输出。**没有采样 JavaScript 调用栈**，不能单凭 CPU 数值声称直接观测到具体 Minimax 函数；producer lease 端口打开也不是单独的 PID 所有权证明。中断后 checkpoint 再次确认同一 g11 unit 仍未提交，sample、incomplete 和单元 receipt 均不存在；这不证明采样后到取消前每一毫秒都在持续计算。

STOP/PAUSE 均在上述在途观察之后设置。没有 `--resume` 的再次启动保持停止/暂停，marker 不被自动撤销，attempt 不增加。PAUSE 案例先完成的是**独立 g5 测试 fixture**：在暂停、未授权恢复检查、显式移除测试 marker 并 resume、以及再次 STOP 后，其 sample SHA-256 始终为 `8ac7a109e964a408c2499e4329f16661cf5b171aedf353f0f76c1bbf34e1438c`，receipt 为 `fa505773acff9ba55ceca94c502be70fb9ae7e15ae7652992154bcbfc06a89d3`，sample 修改时间、producer manifest/checkpoint/progress hash、原记录与该成功单元 attempt=1 均保持不变。未提交的 g11 unit 在显式恢复后由第 2 次 attempt 重新处理，这是允许的；此处不证明一个已完成的产品 g11 标签的恢复。

截止案例的固定绝对 deadline 为北京时间 **04:47:29.557**（epoch ms `1794948449557`）；同一个 worker 的退出收据为 **04:47:29.697**，即截止后 140 ms，supervisor 的 `BUDGET_EXHAUSTED` 事件为 **04:47:29.734**。之后 `--resume` 仍为 `BUDGET_EXHAUSTED`，attempt 保持 1，原截止与 campaign checkpoint 字节不变。140 ms 仅是本机本次观察，并非任何负载下的硬实时承诺。被 guardian 杀掉的 worker 未能把根 `progress.json` 写成终态，其 `RUNNING` 为中断时的旧快照；应以 supervisor 终态和 exit receipt 判断，不能将该旧进度当成当前仍在运行。

四次在途 worker 的 launch 与 exit receipt 身份一致，测试结束时各自的 worker、host 和 guardian PID 均已退出。PID 查询本身有复用风险，本测试以采样时创建时间和同一 receipt 衔接减少歧义；未演练用户重新登录、系统重启或全部机器状态。

## 测试输入、作业与代码 hash

| 场景 | job SHA-256 | plan SHA-256 | 外层 input SHA-256 |
| --- | --- | --- | --- |
| STOP | `116b8501c2c5b0ea4dc847cb034c619ac61a3edb8614a5caaf92559a732bf2da` | `0dec992a7fc8c2cc3159ee486e200c0d5233abf0586b20291573c8bf46a935fc` | `78d93584cd94f17e1558125a5dd3f5aa2b0144d42db483fcf685aa7593c0cc78` |
| PAUSE | `a81ec7d21ce5e0a2eff7cee52a0043c97d144b3213a782a98a506daff237bbdf` | `14c1eeb4f2d7f7be699138637061563d5600b7b0baf5e3ceeb0c818da53db8f5` | `48a7542b3d13d8e975febc896686c333ac371e3965c485cb3ce510375abe5e6c` |
| deadline | `65c16e74d875df24f959f46620a4499b4f7448d85725c4aa8d37113f8a2dd5c3` | `8545005e11ecd80a7a7037daacc4faa7095ce4276c7ce38900c1a84d29f904cf` | `78d93584cd94f17e1558125a5dd3f5aa2b0144d42db483fcf685aa7593c0cc78` |

```text
8a96c16aaf54d3cf29426351bf1f5716b47eeca44c782abd0bf3d1adde173692  web/tools/verify-defensive-campaign-inflight-20261118.mjs
a7d0a3441893e887fe8f754d0e59139ff00fefd543722f27730022ef3ace15e7  web/tools/defensive-data-campaign-v1.mjs
97a7c8f5ed82002135e32ee152c48459d6a401be8ba707e8d8eb638431b33e4b  web/tools/defensive-training-data-v1.mjs
c86e350ab406bf6f759e1b15f8fed398dbe31de8d58791556ede0e8f430d1b16  web/web前端/DefensiveTrainingTeacher.js
b786735c9b8e4d87900116fe17f75f18b8e946c3aaaa0233576b9e2ae65452b6  web/tools/supervise-three-player-job.mjs
22d5070a7a106772768a5ea8ee231563f7b1d8b5206094d1d3ef93e9d3a3dd82  web/tools/windows-job-guardian-20261117.ps1
```

该验证没有证明真实 g11 样本能在指定预算内出标签，也没有验证八状态 pilot 的产率或 B 拟合。任何长运行仍需使用冻结的新 run、完整预算和独立监督，不应把这次控制演练当成训练完成或产品准入。
