# 第二轮 search / joint 拟合独立核验（2026-11-18）

结论：两次拟合的收据、数据身份和候选参数在本次只读核验范围内一致，状态为 **PASS_SCOPED**；这不是棋力验证或产品准入。共同验证集上 joint 的两项 loss 较低，但搜索访问众数命中为 163/200，低于父模型与 head-only 的 168/200。对战结果须单独评估。

## 共同输入和拟合

- 父候选 SHA-256：`44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9`。
- mixed manifest SHA-256：`2053d529ec424da2a5fccc165cea3b0a34d94537fec5604434dc5c2d1e1ab726`；prepared index SHA-256：`bc22e2fab25ad347dac02f2300e89c49c47609c02da925ed0756c2ffb263ab91`。两边 60 份 prepared 文件逐份字节一致。
- 842 行均有 value，600 行有 policy；训练 560 行（其中 400 行有 policy），验证 282 行（200 行有 policy），实际跨 split 共享 genesis 排除 0 行。行来自同一批棋局，不能当作独立对局数。
- 两者均为 CUDA、seed 20261120、batch 32、学习率 0.0001、300 次更新、value 权重 1；head-only 的 policy 权重 0，joint 为 1。各自记录采样 search 6,825、terminal 2,775，共 9,600；相同 seed 和汇总不等于逐 minibatch 已独立重放一致。
- 每个监督收据记录 1 次尝试、0 次异常退出：**本次两次拟合均未发生恢复**。两份收据各列 29 项源码和运行时文件，目前哈希匹配。

| 候选 | SHA-256 | policy / value 更新 | 主干及 policy 20 张张量变化 | value 4 张张量变化 |
|---|---|---:|---:|---:|
| head-only | `3572eb0e254c7c19a8292f8a425538c2280db04dc0b717837a403d50cefe4f16` | 0 / 300 | 0 张；0 / 48,514 个 float32 标量变化 | 4 张；2,321 / 4,225 个标量变化 |
| joint | `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15` | 300 / 300 | 20 张；33,462 / 48,514 个标量变化 | 4 张；2,447 / 4,225 个标量变化 |

训练 identity：head-only `279d4e05dd8c79d57dc7228481bc3bc74e9d347f324a718daa6687264fdf1594`；joint `ac314394da70ca56eb72a77fc2995cc0e87aef071b9ca926f91851fe5e838b53`。检查点外封口及 base64 载荷哈希有效；仅通过 pickle opcode 观察到 model、optimizer、Adam、CPU/CUDA RNG 和 sampling RNG 等字段名称，未以 Torch 独立加载其数值或重放优化器，不能据此声称验证了真实拟合的恢复数值。

## 相同 observation 的验证集比较

每模型在同一批 prepared observation 上用 JS 前向；policy 和 value 按各自 mask 计算，验证集按实际跨 split 共享 genesis 排除。CE 越低表示对访问次数目标的拟合更好；众数命中指模型选中的动作与目标最大访问数并列时也计为命中。

| 模型 | policy CE（200） | value MSE（282） | 访问众数命中（200） |
|---|---:|---:|---:|
| 父模型 | 3.460987495 | 0.968618046 | 168 |
| head-only | 3.460987495 | 0.929566308 | 168 |
| joint | 2.192451530 | 0.893507186 | 163 |

head-only 和 joint 的 JS 验证 CE/MSE 与拟合记录的绝对误差均小于 `6e-8`。验证集中 BLACK 137 行有 113 个标签为 −1；WHITE 145 行有 124 个标签为 +1。joint 在标签为 −1 的 134 行上平均预测 `+0.023725`，标签为 +1 的 148 行上平均预测 `+0.152223`；这是描述性统计，不证明偏差的唯一原因。value 是混合行为策略下记录的实际终局目标，policy 是近似搜索访问分布，并非精确教师。loss 降低不证明棋力提升、概率校准或准入。

## 工件、校验与复现边界

相对仓库路径：`working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277/round-2/` 简记为 `$round`。

- `$round/fit-readonly-audit-v1.json` SHA-256 `529dec2cfbc50bc02a4e5a2ce0dfdb328db60680ffb537df416aef8c4a99a60c`，完整 JSON 已产生且解析为 PASS_SCOPED；原进程退出码未保留。审计脚本 `$round/audit-fit-readonly-v1.py`；原调用为 `python -X utf8 $round/audit-fit-readonly-v1.py`，从仓库根目录执行。脚本使用独占创建并拒绝覆盖现有报告；原报告保留时直接重跑会失败。
- `$round/fit-same-observations-v1.json` SHA-256 `c2c18e86bbb29b1eb68689120d4380c74090fe0150bf30737f9b766e5e3db5c9`，比较进程 exit 0。比较器 `web/tools/compare-native-pv-fit-candidates-v1.mjs` SHA-256 `f8d8df15942d0487a964f26e001c8eeb097ca24900c3e45bd6a0e280c9097abe`。该运行使用的固定截止时间是 `1795034400277`，输出要求是新文件；截止后原命令会拒绝运行，不得为复现延长原任务窗口。
- mask 分母合成测试：`node web/web前端/tests/verify-native-pv-fit-comparison-v1.mjs`，exit 0。该测试不代表棋力或真实训练恢复测试。

实际数据、配置、checkpoint、收据和报告都位于上述本地 scratch；这些只是本轮证据，候选尚未准入。

比较器的原参数可按下列形式重建（从仓库根目录的 PowerShell 执行；仅在原固定截止时间之前，且使用尚不存在的输出路径时可运行）：

```powershell
$round = (Resolve-Path 'working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277/round-2').Path
$parent = (Resolve-Path 'working/tmp/high-level-ai-20261117/native-pv-g11-pilot-1794989376574/fit/candidate.json').Path
node web/tools/compare-native-pv-fit-candidates-v1.mjs `
  --prepared-root (Join-Path $round 'head-only') `
  --index-sha256 bc22e2fab25ad347dac02f2300e89c49c47609c02da925ed0756c2ffb263ab91 `
  --candidate parent $parent 44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9 `
  --candidate head (Join-Path $round 'head-only/candidate.json') 3572eb0e254c7c19a8292f8a425538c2280db04dc0b717837a403d50cefe4f16 `
  --candidate joint (Join-Path $round 'joint/candidate.json') d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15 `
  --output (Join-Path $round 'fit-same-observations-reproduction.json') `
  --deadline-epoch-ms 1795034400277
```
