# 神经模型兼容性试验

状态：**PASS_WITH_LEGACY_LIMITATION**。70/85 样本通过；0 失败。范围：g11 triangle / territory-v3 / classic; compatibility trial, not playing strength or training parity。

命令：`node web/tools/probe-existing-ai-models-20261117.mjs`。用首个真实 pilot 的动作逐步原生回放并校验前后状态摘要，重复前向；PASS 的动作索引为 66。原 pilot 最后一步 PASS 已终局，因此另从真实前缀分叉并原生执行一次合法 PASS。检查所有合法根、坐标、有限且归一的先验、研究网络 value、来源状态不变和权重哈希。model-free 没有 value。样本结果及模型身份见 [JSON](NEURAL-COMPATIBILITY-v2.json)，原始状态及输出保留在本地临时目录。

legacy 三个模型按原清单在有合法落点时不提供 PASS，记录为 EXPECTED_LEGACY_LIMITATION；模型观察未显式包含完整逻辑边与 Superko 历史，历史用于合法掩码。model-free 源训练编码器 dqn.py 使用动态 PASS 索引 game.num_points，g11 为 66；这不单独证明历史 checkpoint 训练来源。Python/Web 数值 parity 本次未执行；同模型重复只检查确定性，不是跨实现正确性证明。原始研究模型及 v2 模型在 v3 均为兼容试验；g11 不在 legacy 模型训练尺寸中。

失败明细：
- 无

外部运行收据：退出码 0，墙钟 4.531 秒；与修前 v1 分开保存，源及脚本哈希见 v2 JSON。
