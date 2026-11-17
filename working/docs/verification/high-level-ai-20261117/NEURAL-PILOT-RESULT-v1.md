# g11 神经模型 pilot 独立核验结果

四局均自然终局。GAIL 对 Minimax 3 的两局全胜，topology GNN transfer 模型对 Minimax 3 的两局全负。每组交换一次座位。独立复核器使用正常引擎逐步重放了全部 180 个动作和四个终局，共 184 个持久单元，并核对了行动方、完整历史、合法性、前后状态摘要、模型加载、Worker 返回、来源和监督收据。两个 job 串行，各一次运行尝试、无异常退出，均在共同截止时间前结束。

| 对局 | 黑方 | 白方 | 行动数 | 原生离散 area（黑:白） |
| --- | --- | --- | ---: | ---: |
| GAIL 组 1 | GAIL | Minimax 3 | 52 | 36:8 |
| GAIL 组 2 | Minimax 3 | GAIL | 67 | 5:43 |
| topology 组 1 | topology GNN + PUCT | Minimax 3 | 17 | 5:44 |
| topology 组 2 | Minimax 3 | topology GNN + PUCT | 44 | 32:19 |

这是当前 Web Worker 路径、同一 g11 初始局面的四局兼容性和成本 pilot；不能据此给 17 个模型排名或推断泛化棋力。原生 Worker 可能采用终局 PASS、部分搜索、进度回退和公共战术覆盖。GAIL 的 61 个动作中 2 个由原生即时获胜 PASS 给出，其他 59 个未报告搜索完整度；topology GNN 的 29 个动作均记录完成 16 次 PUCT 模拟。对手 Minimax 在 GAIL 组 58 次动作中 16 次记录部分搜索，在 topology 组 32 次动作中 9 次记录部分搜索；后者另有 2 次原生即时获胜 PASS。进度消息是过程记录，不能仅凭发出次数推断被最终采用。

| 组别 | 响应时间 p50 / p95 / 最大 | 动作验收时间 p50 / p95 / 最大 | 超过 10 秒响应预算后才验收 |
| --- | --- | --- | ---: |
| GAIL | 245 / 5093 / 5103 ms | 266 / 5114 / 5152 ms | 0/119 |
| topology | 592 / 5106 / 5145 ms | 621 / 5125 / 5163 ms | 0/61 |

以上时间按整组双方动作统计，p50/p95 采用 nearest-rank。响应时间包含每步创建新 Worker 和模型冷加载，验收时间另含合法性校验、执行及状态序列化。浏览器和移动设备的上屏延迟仍待测量，当前计时器只强制限制响应阶段。

独立命令 `node web/tools/verify-ai-neural-g11-pilot-20261118-v1.mjs` 退出 0，最终带策略分层的运行耗时 1.159 秒、外部墙钟 1.618 秒；脚本 SHA-256 `310d426efa6f2a11ce17e6d35e507269344e1c7fa69be0083c1b74641f5f34c0`。结果、原始 checkpoint/监督收据哈希和完整紧凑统计见 [JSON](NEURAL-PILOT-RESULT-v1.json)；逐步轨迹、模型输入与概率保留在本地临时目录。冻结协议和首启复核见 [协议](NEURAL-PILOT-PROTOCOL-v1.json) 与 [启动审查](NEURAL-PILOT-START-REVIEW-v1.md)。

model-free Worker 不回显模型 ID，本次身份依据请求、清单、选中权重及受限 fetch 的加载记录；topology PUCT 还回显模型 ID。GAIL 与当前 Python 架构的同权重同输入数值核对已通过，但旧 checkpoint 训练时的源码版本以及 Python/Web 独立编码器的一致性仍未证实。结果不代表产品准入、微信同步或公开发布。
