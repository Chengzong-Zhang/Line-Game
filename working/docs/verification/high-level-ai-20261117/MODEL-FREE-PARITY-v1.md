# Model-free 同权重同输入数值对照 v1

对五个现有导出模型，各取 g11 / territory-v3 的五个局面；复用 Web 实际编码的同一 842 维 float32 输入，将清单内 F32 张量严格加载进当前 PyTorch 源类。只比较同输入前向和合法根 softmax，不是独立编码器或历史 checkpoint 身份的验证。未训练或改动权重。

| 模型 | Web 与当前 Python 最大合法先验差 | 最高先验动作不同局面 | Web 与 Python ReLU 对照最大先验差 |
| --- | ---: | ---: | ---: |
| dqn-all-sizes-e2000 | 1.5690579e-08 | 0/5 | 1.5690579e-08 |
| ppo-all-sizes-e2000 | 0.18150998 | 0/5 | 1.9466916e-07 |
| sac-all-sizes-e2000 | 5.2866253e-08 | 0/5 | 5.2866253e-08 |
| gail-all-sizes | 0.36272629 | 1/5 | 5.3015961e-08 |
| gan-all-sizes | 0.19709721 | 2/5 | 1.4486153e-07 |

DQN 和 SAC 的现行 Python 模型使用 ReLU。PPO、GAIL、GAN 所用的 `ActorCritic` 使用 Tanh；Web 当前对所有 family 使用 ReLU。对三者，ReLU 对照与 Web 的最大先验差均小于 2e-7，支持激活函数解释。本样本中 GAIL 开局最高先验动作 Web/Python 为 45/63；GAN 开局为 60/38，PASS 后局面为 66/19。

2026-10-13 Git 快照 `aca7ba34` 已包含 Tanh ActorCritic 和使用该类的对抗训练生成器，但不能据此证明 9 月历史 checkpoint 运行时代码；本工作树中导出脚本所列原 checkpoint 不存在。上表不构成棋力评估。

Web 捕获步骤退出码 0，耗时 0.703 秒；Python 对照退出码 0，耗时 10.219 秒，设 30 秒外部超时。逐项数值、输入、输出及脚本哈希见 [JSON](MODEL-FREE-PARITY-v1.json)，原始文件保存在 `working/tmp/high-level-ai-20261117/neural-compatibility/`。这些测试发生于任何后续修复之前。

复现命令（需安装 PyTorch 与 NumPy）：

```text
node working/tmp/high-level-ai-20261117/neural-compatibility/capture-model-free-parity-v1.mjs
C:/Users/zcz/anaconda3/python.exe working/tmp/high-level-ai-20261117/neural-compatibility/compare-model-free-parity-v1.py
```

以上命令读取运行时源码；若源码已修复，重跑将检验新版本，不能重现修复前输出。原始运行时源码哈希见先前兼容性报告。

原始执行源码已按字节归档；输入条件、脚本哈希、环境、版本及安全复现步骤见 [baseline 说明](baseline/README.md)。原始 pilot checkpoint 未纳入 Git，单独 clone 不含此必需输入。
