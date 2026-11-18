# C 数据与训练组件：实现和实际验证分界

后续状态：实现初稿之后，用户已批准新增10分钟工程窗口并实际完成6项CPU/CUDA合成恢复测试与24行正常trained数值对照。该窗口已关闭。下面“Python未执行”是实现初稿时点的记录，当前以 [新增窗口结果](C-ENGINEERING-WINDOW-RESULT-20261118.md) 为准；真实原生训练闭环、独立supervisor强杀和棋力门仍未完成。


2026-11-18。C的持久准备、训练控制器、Python训练器和正常非零value加载路径已有隔离实现；**Python训练器尚未执行，C仍没有新训练模型或棋力结果。** 原八小时生产实验没有重启。本轮只实际运行新的低成本开发回归；Python只用于源码整理与不导入模块的语法检查，没有运行Torch、优化器或生产采样。

| 组件 | 新增行为 | 目前证据 |
|---|---|---|
| `prepare-native-policy-value-data-v1.mjs` | 原始轨迹/证明及源码绑定；manifest分组和跨split状态检查；逐记录原子提交、连续孤儿重验、半写隔离、暂停与源码漂移拒绝；全完成才发布index | g5工程fixture exit0，18.600秒；函数级故障注入，未做真实强杀 |
| `train-native-policy-value-v1.mjs` | 有界准备与进度镜像；独立外层互斥；向Python传固定原字节身份；候选/检查点/来源收据；COMPLETE既有收据只读复核；缺收据的完成态只读补记路径 | 准备与合成完成态复核fixture exit0，4.786秒；未启动Python，未验证实际Torch checkpoint |
| `python-candidate-envelope-v1.mjs` | 核原始嵌入body字节hash，避免JS将Python的0.0改成0；不重新序列化浮点后封口 | 合成运输负例exit0，154ms；不独立证明canonical格式或来源 |
| `native-policy-value-trained-inference-v1.mjs` | 独立正常trained schema，允许非零value；24张量/float32/状态检查与raw-byte pin；不调用旧test-only入口 | 合成张量手算对照exit0，227ms；非零value约定与掩码通过，未做真实trained CPU/CUDA parity |
| `train_native_policy_value_v1.py` | head-only/joint、按mask独立均值；train/validation隔离及公共genesis单列；model/Adam/RNG/计数全状态原子checkpoint；只读完成态、OS互斥、固定deadline；新trained封套导出 | AST通过及Terra xhigh静态审阅，**没有执行** |
| `verify_native_policy_value_training_v1.py` | 合成g5函数级中断、完整状态比较、mask/损坏拒绝、暂停、互斥、完成只读与零时间片测试设计 | AST通过，**没有执行**；临时原始证据改为保留，当前源hash已另记新协议 |

三项Node控制器/运输/正常数学检查使用最终来源前后核验，全部exit0、无stderr；紧凑原收据为 [NATIVE-C-CONTROLLER-ENGINEERING-20261118.json](NATIVE-C-CONTROLLER-ENGINEERING-20261118.json)。准备器原收据为 [NATIVE-C-PREPARE-ENGINEERING-20261118.json](NATIVE-C-PREPARE-ENGINEERING-20261118.json)，范围解释见 [持久准备报告](NATIVE-DURABLE-PREPARATION-RESULT-20261118.md)。控制器fixture故意以Node可执行文件作为不应被调用的Python占位，并使用非Torch合成payload，不能拿它证明真实训练闭环。

独立Terra审阅推动修复：同split重复状态准备/消费不一致、value目标禁用仍可能标已训练、完成态再次验收改写checkpoint、内外互斥端口可能碰撞。后两项现由只读完成路径和不重叠端口区间处理。per-attempt时间片耗尽在验证已有进度后记YIELDED；绝对预算触发仍由独立supervisor硬截止统筹。详见 [独立静态复核](C-RELIABLE-TRAINING-IMPLEMENTATION-REVIEW-20261118.md)。

公共genesis是明确允许并统计的共享例外，主泛化指标排除实际跨split共享部分；同split重复被保留计数，会影响训练权重。完整原始state与原生合法mask负责规则真实性，网络观察仍不含完整Superko历史。raw hash、封套或模型的trained标记都不独立认证来源、监督状态或棋力。

下一步在明确的新小窗口执行 [有界验证清单](../../../task/high-level-ai-20261117/C-ENGINEERING-VERIFICATION-PROTOCOL-v1-DRAFT.md)，再补真实原生数据→Python→JS数值闭环和C自身独立监督/真实中断。通过这些门后，才能冻结新生产数据与拟合规模；策略/value搜索、独立棋力、目标iPhone和真人盲测、多种扩展棋盘仍未完成。
