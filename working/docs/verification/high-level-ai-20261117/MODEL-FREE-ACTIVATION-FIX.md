# Model-free 激活函数修复与验证

本轮在实际训练目标选择之前继续核实现存模型，定位到 Web 推理函数与当前训练/导出代码的结构差异。源基线为 `803273a1`，修复范围为 `web/web前端/ModelFreeAI.js`。

## 因果证据

PPO 的 `ActorCritic` 使用两层 Tanh，GAIL/GAN 的训练生成器复用该类。DQN 与 SAC 使用两层 ReLU。导出器保存权重张量及其名称、尺寸和哈希，Web 曾对全部五个模型家族执行 ReLU。

同一 F32 权重、同一 Web 编码的 842 维输入、同一合法动作集合下，五个 g11 局面的 PPO/GAIL/GAN 最大合法先验差分别为 0.18151、0.36273、0.19710。GAIL 的一个局面、GAN 的两个局面最高先验动作与当前 Python 类不同。把 Python 对照的激活临时替换为 ReLU 后，三者与旧 Web 的最大先验差均小于 2e-7。DQN/SAC 原定义与 Web 已接近一致。

此控制支持激活函数解释。十七个模型的基本加载、有限值和动作掩码检查此前通过，仍然漏掉了该差异，因此本次增加跨实现数值对照及可解析的两层激活回归。详细修前证据见 `MODEL-FREE-PARITY-v1.md/json`。

## 最小修复

Web 的两层隐藏层按家族选函数，PPO/GAIL/GAN 使用 Tanh，DQN/SAC 使用 ReLU。构造器拒绝未支持的家族。模型文件、清单和训练参数保持原始字节，修复后的推理函数由新源码哈希绑定。

新回归 `verify-model-free-activation-20261117.mjs` 用负的第一层隐藏单元与非零第二层偏置，分别解析两层输出和合法动作概率，同时覆盖全部五个家族、未知家族拒绝、g11 PASS 索引 66、概率归一化和源局面不变。它能够检测任一层再次误用激活函数。

## 验证

- 五模型乘五局面的修后同输入对照，25/25 个最高合法先验动作与保存的 Python 参考一致，最大合法先验误差约 3.81e-7，最大合法 logit 误差约 3.82e-6。详见 `MODEL-FREE-PARITY-after-v1.md/json`。
- 总控串行运行新激活回归、既有主动 PASS、Worker PASS、ResearchAI 和 research Worker 五项检查，全部退出 0，约 11.4 秒。命令、逐文件哈希和耗时见 `MODEL-FREE-ACTIVATION-REGRESSIONS.json`。
- 十七个模型在五种 g11 状态的修后兼容复查中，七十项通过，十五项为三个旧 Research 模型既有的无一般 PASS 限制，零项其他失败。详见 `NEURAL-COMPATIBILITY-v2.md/json`。

修后 ModelFreeAI SHA-256 为 `3c4789f55912a240ff0174c58567d479ca1e1b953b371639a3ba7665a3141a92`，新增回归 SHA-256 为 `de47c5128e30725ae460bcf804fe92921bc6c97d5f249afea65c77c91c07cbc8`。

## 结论范围与后续依赖

本次按现存训练/导出代码恢复家族定义。当前可达 Git 中最早的相关源码快照已使用 Tanh，但九月原始 checkpoint 的训练源码版本尚未证实，导出器列出的原 checkpoint 在本工作树中缺失。F32 同输入对照也没有验证 Python 和 Web 的独立编码器完全一致。

本轮修改只覆盖当前 Web 模块，微信兼容 override 和冻结 Worker 各有独立来源。后续平台同步、浏览器缓存版本、真机表现和产品准入分别验证。新推理函数需要重新冻结对局来源，旧结果继续按原字节与提交解释。下一步先做预算内真实完整对局校准，训练路线、总体棋力和真人盲测继续保留在 Goal 中。
