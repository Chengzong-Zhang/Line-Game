# 神经模型兼容性试验

状态：**PASS_WITH_LEGACY_LIMITATION**。70/85 样本通过，另有 15 个样本符合旧模型声明但缺少一般情况下的 PASS；0 个其他失败。范围：g11 triangle / territory-v3 / classic; compatibility trial, not playing strength or training parity。

命令：`node web/tools/probe-existing-ai-models-20261117.mjs`。用首个真实 pilot 的动作逐步原生回放并校验前后状态摘要，重复前向；PASS 的动作索引为 66。原 pilot 最后一步 PASS 已终局，因此另从真实前缀分叉并原生执行一次合法 PASS。检查所有合法根、坐标、有限且归一的先验、研究网络 value、来源状态不变和权重哈希。model-free 没有 value。样本结果及模型身份见 [JSON](NEURAL-COMPATIBILITY.json)，原始状态及输出保留在本地临时目录。

legacy 三个模型按原清单在有合法落点时不提供 PASS，记录为 EXPECTED_LEGACY_LIMITATION；模型观察未显式包含完整逻辑边与 Superko 历史，历史用于合法掩码。model-free 原训练编码器 `research/iclr2027/lifeline_rl/model_free/dqn.py` 的 `encode_game` 用 `mask[game.num_points]` 表示 PASS；PPO、SAC 和对抗训练引用同一编码器，导出器按原张量顺序写入，因此 g11 的 PASS 索引为 66。此源码对应关系不单独证明历史 checkpoint 的训练来源。Python/Web 数值 parity 本次未执行；同模型重复只检查确定性，不是跨实现正确性证明。原始研究模型及 v2 模型在 v3 均为兼容试验；g11 不在 legacy 模型训练尺寸中。

失败明细：
- 无

外部运行收据：Node 退出码 0，硬超时上限 40 秒，墙钟 4.656 秒；脚本 SHA-256 `bc7372a14bc45997f3444310607a133721c87ae0c27944d57ccb712bc37a273d`。检查了每个非终局样本的 66 个点位索引与 PASS 66 的映射；输出只应覆盖当时合法根，而非要求全部 67 个动作都合法。
