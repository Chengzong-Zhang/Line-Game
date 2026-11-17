# Model-free 修后同输入数值对照

修后五个模型各在五个 g11 局面与修前保存的 PyTorch F32 参考值比较，25/25 局面的最高先验动作一致；以下最大误差均小于 3e-5。Web 842 维输入和合法掩码与修前逐字一致。

| 模型 | 最大合法 logit 差 | 最大合法先验差 | 最高先验动作不同 |
| --- | ---: | ---: | ---: |
| dqn-all-sizes-e2000 | 5.9604645e-08 | 1.5690579e-08 | 0/5 |
| ppo-all-sizes-e2000 | 3.8146973e-06 | 3.8099933e-07 | 0/5 |
| sac-all-sizes-e2000 | 4.7683716e-07 | 5.2866253e-08 | 0/5 |
| gail-all-sizes | 1.9073486e-06 | 1.0224919e-07 | 0/5 |
| gan-all-sizes | 9.5367432e-07 | 2.164155e-07 | 0/5 |

对照使用相同导出 F32 权重、Web 捕获的相同编码输入及合法根集合，复用 [修前 Python 参考](MODEL-FREE-PARITY-v1.json)。它不能证明 Python 与 Web 的独立状态编码一致，亦不能证明历史 checkpoint 的运行时代码版本。完整逐局结果和源码、输入及参考结果哈希见 [JSON](MODEL-FREE-PARITY-after-v1.json)。

命令与收据：

```text
node web/tools/probe-existing-ai-models-20261117.mjs
node working/tmp/high-level-ai-20261117/neural-compatibility/capture-model-free-parity-after-v1.mjs
node working/tmp/high-level-ai-20261117/neural-compatibility/compare-model-free-parity-after-v1.mjs
```

三项退出码均为 0，分别耗时 4.531、0.766 和 0.156 秒，整组外部时限 35 秒。兼容性试验另见 [v2 报告](NEURAL-COMPATIBILITY-v2.json)；旧模型的 PASS 限制仍然存在。

原始执行源码已按字节归档；输入条件、脚本哈希、环境、版本及安全复现步骤见 [baseline 说明](baseline/README.md)。原始 pilot checkpoint 未纳入 Git，单独 clone 不含此必需输入。
