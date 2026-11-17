# 神经模型评估独立复审 v2（2026-11-18）

结论：**针对本机 Web Worker，修复后的入口可进入拟定的四局 g11 校准 pilot 的具体任务配置与预算审查**；本结论不是长评估、产品准入或发布许可。四局限定为 GAIL 对 Minimax 3、指定的 topology GNN transfer 模型对 Minimax 3，各换座两局。实际配置、监督 job、来源与预算仍须冻结并在启动前逐项核查；本报告不预先批准尚未看到的 job。

本次只读审查，不自行运行训练、对局、性能或恢复测试。初始阻断和旧快照哈希保留于 [首次审查](NEURAL-EVALUATION-REVIEW.md)，不被本报告覆盖。当前源码 SHA-256：`ModelFreeAI.js` 为 `3c4789f55912a240ff0174c58567d479ca1e1b953b371639a3ba7665a3141a92`；arena 为 `7f76055afb27ca011644efe27872683ece7ff116c2bb24250f4645da6ffc288c`；新版直接回归为 `7e99c6b691a909882e204b7fd70e206f14780be535d4a8774123c5ae0887a227`；新版监督恢复测试为 `02bc8fe7e94100245d4d0ae649abfb7c81e247f3d7394f038d70b233d972920d`。具体 job 应重新绑定完整源码及资源闭包。

## 修复与核验

当前 Web model-free 的两层隐藏层按 PPO/GAIL/GAN 使用 Tanh，DQN/SAC 使用 ReLU，未知 family 被拒绝，与当前 Python 训练类和导出器定义一致；清单和权重未由此修复改写。五模型各五个局面同导出权重和 Web 捕获输入，与当前 PyTorch 类比较，25/25 最高合法先验动作一致，最大合法 logit 差约 3.82e-6、先验差约 3.81e-7，详情见 [修后数值对照](MODEL-FREE-PARITY-after-v1.md)。这不是 Python/Web 独立编码器的 parity；9 月原 checkpoint 训练时的源码版本也尚未确认，因此称“与当前架构一致”，不称已证实历史模型完整复现。

主任务报告修后 activation、model-free 自愿 PASS、model-free Worker PASS、research AI 与 research Worker 五项回归均退出 0；我核对了 `working/tmp/high-level-ai-20261117/model-free-activation/regressions.json` 的各项结果和上述源码哈希。17 个模型的有界兼容试验记录 70 个通过、15 个 legacy PASS 限制、无其他失败，见 [兼容性报告](NEURAL-COMPATIBILITY-v2.md)。它们不是棋力结果。

主任务报告新版直接回归退出 0，比较了首动作完整内容和四个进度单元；真实 neural-puct 的监督恢复测试退出 0。后者先核对私有 run 的活跃 attempt、launch、进程命令行后终止 arena 进程，并比较恢复后的完整持久前缀；我核查其测试源码及 `working/tmp/high-level-ai-20261117/arena/neural-supervisor-kill-sKaak9/` 收据：第 1 次非正常退出且 `cancelled: null`，监督状态 COMPLETE、两次尝试、一次异常退出、18 个进度单元，进度显示两局完成。主任务报告的 16 个动作与两个终结单元相符。该短测不证明断电、登录恢复或所有模型/环境的中断恢复。

## 试验解释与保留条件

两组换座都从相同初始局面出发，只有四局，适合验证完整链路和预算，不足以排名 17 个模型、估计泛化胜率、支持模型晋升或训练结论。终局获胜 PASS、部分搜索、进度回退和公共战术覆盖可能参与结果；结果应称 Worker 路径表现。此 arena 每步冷启动 Worker 并包含加载计时，与浏览器实际 READY 看门狗及进度采用机制不同；不能报告为设备端时延。

model-free Worker 不回显模型身份，所用身份依据是请求、清单、受限 fetch 的实际权重和摘要；Neural PUCT 另回显模型 ID。完整历史送入规则引擎不等于模型观察包含完整逻辑边和历史。v1 原有 checkpoint 绑定旧源码，新入口不能直接恢复；使用旧工件必须保留其原始来源。

GAIL 的修复只落在本次 Web 源路径；微信 override 和历史冻结 Worker 未纳入本次修改与验证。拟定任务仍需在本报告外确认每个 job 的确切模型 ID、座次、规则、预算、监督独占、恢复与来源闭包；任何源码、配置或选定权重漂移后不得沿用本次放行。
