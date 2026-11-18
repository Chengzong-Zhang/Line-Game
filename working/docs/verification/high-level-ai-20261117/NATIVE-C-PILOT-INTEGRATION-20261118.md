# C 数据、搜索与对局入口已接通

Terra high 完成 arena→原生自然终局 value-only 数据转换及三阶段 pilot 配置准备器；Terra xhigh 完成正常 trained C 的 worker/arena 适配与最小 fixture；总控接入现有 arena v6，并把 v6 重放合入现有 verifier，移除复制版 verifier。没有新增监督框架。

实质接缝为：新完整轨迹重放→value 数据 manifest→现有 C 准备/训练入口→正常 trained JS→原生 PUCT→逐动作持久完整对局。终局行为不冒充 policy 标签。新 v6 与 v4/v5 保留相同 schedule/checkpoint 结构。

发现并修正了一个会使比较失效的行为：原搜索 maxSimulations=0 时根本不调用网络，只选首个合法动作。现正时间预算的零模拟调用一次根 evaluator，按 prior 选择，visits/valueSum 均保持零；零时间仍如实回退。普通搜索路径保留。裸策略与价值搜索分别标注，回退继续单列。

实际 Node 开发回归五项全部退出 0：

| 检查 | 用时 |
| --- | ---: |
| 纯 mock 搜索、零模拟 prior、状态恢复 | 0.476 秒 |
| 对手节点的四模拟 Q 视角 | 0.247 秒 |
| 旧 g5 合成训练候选、worker、实际单次 prior、回放 | 0.956 秒 |
| 合成自然终局转换→实际持久准备器 | 4.548 秒 |
| 原有 v4 产品保护规则、开局、恢复、重放 | 4.814 秒 |

逐命令输出与当次源码 SHA 见 NATIVE-C-PILOT-INTEGRATION-20261118.json。配置准备器另实际生成一份 data 计划（status DRAFT_NOT_STARTED，config SHA c936cf1f095a2efb4f0e20507c318d711597a3338eaac3bfbf6165ce8ed92279）；没有启动对应 worker，也没有开始生产计算窗口。

没有新的 Torch、标准盘采样、训练或棋力对局结果。g5 合成候选来自此前已关闭的十分钟窗口，不是新产品模型。真实 g11 C、小试训胜率、手机与真人盲测继续未完成。

后续具体执行见 working/task/high-level-ai-20261117/C-G11-PILOT-v1.md：新一小时内计划8局数据、100次 head-only 更新、8局对照。先获得该新增时间的明确答复，再启动，整体 Goal 保持 active。
