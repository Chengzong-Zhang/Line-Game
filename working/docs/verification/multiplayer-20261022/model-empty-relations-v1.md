# 多人模型空邻接计算优化

2026-10-22。仅修改 `web/web前端/MultiplayerModel.js` 的多人推理路径；原 `ResearchAI.js` 保持不变。参考入口 `createMultiplayerReferenceModel` 仍调用原始 `forwardGnn`。

拓扑网络为没有邻接点的行构造全零向量，再做无偏置的 64×64 投影。有限权重下该结果严格为正零；优化仅省去这部分乘法，仍执行正零加法以保留负零归一行为。非空行的邻接顺序、每次 Float32 累计、矩阵乘法顺序、残差、LayerNorm 和共享输出头全部保留。

| 尝试 | 对照结果 | 决定 |
| --- | --- | --- |
| 省去空邻接行的全零投影 | 相同16个局面交替7轮，整组中位1967.4→1413.5毫秒（减少28.15%）；每个局面的中位加速1.16–1.78倍，7轮总耗时均下降 | 保留 |

独立验证覆盖88个实际Python探针，以及3–6人边长15的初始、第32、96、128手共16个局面。其中12个六边形局面有631个节点。最终隐藏层1,871,232个Float32值和所有29,238个落点分数逐位相同，价值、跳过分数及合法落子概率完全相同，完整输入规则状态未改变。原Python数值一致性检查也再次通过：最大概率误差2.4491e-7，最大落点分数误差1.1325e-6，最大价值误差2.2837e-7。

执行命令（仓库根目录）：

```powershell
node 'web/web前端/tests/verify-multiplayer-model-sparse.mjs' 'local_artifacts/multiplayer-20261022/training-sac-v2/parity-probes.json' 'local_artifacts/multiplayer-20261022/latency/fixtures.json' 'docs/verification/multiplayer-20261022/model-empty-relations-v1.json' 7
node 'web/web前端/tests/verify-multiplayer-model-parity.mjs' 'local_artifacts/multiplayer-20261022/training-sac-v2/parity-probes.json' 'docs/verification/multiplayer-20261022/model-empty-relations-python-parity-v1.json'
```

首个脚本拒绝覆盖已有报告，复现应使用新的输出文件名。计时在相同桌面Node进程中、两个实现均预热后交替执行，包含完整模型evaluate；不包括模型加载、Worker往返或搜索，也不证明任意设备和局面均小于一秒。未剪掉任何合法落子或非空关系；输出等价本身不证明训练模型棋力。

绑定证据：

- 模型源码 SHA-256：`7813e04ee2d580cd13513288fcdc30ac06bd73794ad106d1b631422ab6ffd79f`
- 原ResearchAI源码 SHA-256：`f20be33d27fc35c5b85fbf88da6325d508cccf2ae90f81286434722b3359b039`
- 权重 SHA-256：`5bddac4bc411a01d263bb7deda410946c99bf24faa635578ec0db6bbcfc49508`
- 逐位与计时报告：`model-empty-relations-v1.json`，SHA-256 `08108b5328f959f8b5f1a9c884812389df8b15927ad5349b41f37f8a7b6e73c2`
- Python对齐报告：`model-empty-relations-python-parity-v1.json`

完整探针、夹具、源码和命令散列保存在JSON报告中。此优化会改变浏览器实际加载的源码哈希，旧浏览器回执不能当作本次优化后的端到端验证。
