# C 标准盘第一轮棋力小试训

状态：实现与开发回归已准备，尚未启动。原首夜八小时和追加十分钟均结束；本计划申请新的一小时本机窗口，不需要再次选择 C 方法。

## 要回答的问题

已有 B 第二轮在两个已观察开发开局仅 7 胜 9 负，蒸馏标签少且泛化差。新实验直接学习原生完整终局输赢，先只更新 value 头，保留 B 的全部策略参数，再把预测用于原生 PUCT。检验这个整体改变能否改善完整对局。训练 loss 下降不作为成功条件。

## 固定范围

三角边长 11、双人、territory-v3、classic 起点、duel-first-unprotected-v1。RTX 4060 Laptop 本地 CUDA。全部步骤共用起点与起点后一小时的绝对截止，串行执行，恢复不延长时间。

1. **新完整数据，计划 8 局。** greedy、Minimax2、MCTS64；每个新开局两种对手组合各换座。两开局首步不同，整开局分 train/validation，不使用旧 c/d 或旧 697 开发记录。行为来自经典对手，属于终局价值训练的起步数据，不称搜索策略标签或已完成自对弈训练。只接受自然终局；失败或截断单独报告，不能填平局。
2. **价值拟合，计划 100 次更新。** head_only、CUDA、batch32、lr0.001、policyWeight0、valueWeight1。父 C 初始化候选 `33a535fb…` 的元数据确认其策略继承第二轮 B `fb8dc0fd…`；新价值头此前未训练。保留模型、Adam、RNG、样本和更新计数，沿现有 supervisor/controller 恢复。
3. **完整开发对局，计划 8 局。** 两条另选新开局；C 的 64 次上限 PUCT 分别对同候选零模拟策略、Minimax3，各换座。每步总响应上限 1000ms；C 搜索 750ms（其中立即终局证明最多 75ms），Minimax 750ms。零模拟策略 priorMix0、proof0，实际计算一次根先验；不能用固定首合法动作冒充裸策略。
4. **复盘决定下一次实质改动。** 原生逐动作重放，按对手、开局、先后手汇总胜平负、真实模拟数、立即胜、prior/合法回退、超时和响应。搜索+价值整体若无改善，定位其实际失败局面；不自动扩大训练量或发布。此规模只作开发信号，不能证明稳定优势、真人或盲测通过。

同候选裸策略在 head_only 参数保持不变且无回退的条件下对应继承的 B 策略，可避免旧 B loader 对历史源码的依赖。它不能单独区分搜索、立即终局证明和学习价值各自的收益。后续需再做价值消融，不能据本轮把全部增益归因于 value。

## 可执行入口

全部命令在实际工作树执行，`PILOT` 是 `working/tmp/` 或 `working/local_artifacts/` 下的新绝对路径；`START` 为新窗口开始毫秒，`END=START+3600000`。以下只在新窗口得到明确答复后运行。另一次纯配置准备演练 `native-pv-plan-fixture-1794988872065` 没有启动 worker，不是授权窗口。

```text
node web/tools/prepare-native-pv-pilot-v1.mjs --stage data --pilot-root PILOT --start-epoch-ms START --deadline-epoch-ms END
node web/tools/supervise-ai-experiment-20261117.mjs --job PILOT/data/job.json --detach

node web/tools/verify-ai-baseline-screening-20261118.mjs --config PILOT/data/config.json --checkpoint PILOT/data/checkpoint.json
node web/tools/native-value-dataset-from-arena-v1.mjs --config PILOT/data/config.json --checkpoint PILOT/data/checkpoint.json --split-map PILOT/data/split-map.json --output-root PILOT/dataset

node web/tools/prepare-native-pv-pilot-v1.mjs --stage fit --pilot-root PILOT --start-epoch-ms START --deadline-epoch-ms END --dataset-root PILOT/dataset --parent-candidate ABS_C_INIT --python ABS_RL310_PYTHON
node web/tools/supervise-ai-experiment-20261117.mjs --job PILOT/fit/job.json --detach

node web/tools/prepare-native-pv-pilot-v1.mjs --stage eval --pilot-root PILOT --start-epoch-ms START --deadline-epoch-ms END --c-candidate PILOT/fit/candidate.json
node web/tools/supervise-ai-experiment-20261117.mjs --job PILOT/eval/job.json --detach
node web/tools/verify-ai-baseline-screening-20261118.mjs --config PILOT/eval/config.json --checkpoint PILOT/eval/checkpoint.json
```

`ABS_C_INIT` 的实际相对位置为 `working/tmp/high-level-ai-20261117/native-policy-value-numerical-20261118-v1/candidate.json`，SHA `33a535fb8cee91421f7f9acd912fb917bc22d06fcc837fcbb02f95a73fbb269c`；Python 为 `C:/Users/zcz/anaconda3/envs/rl310/python.exe`。准备器从原始字节核对并写出每阶段 config/job/plan，不会自行训练或评估。

每阶段 `progress.json`/`supervisor-state.json` 提供实际进度；`checkpoint.json` 或 `native-pv-checkpoint.json` 提供恢复状态。在对应阶段目录创建 `PAUSE` 或 `STOP` 使用已有控制机制，整个窗口结束后不启动下一阶段。不会自动发布候选。

## 时间与验证边界

一小时是上限，不承诺完成全部计划。数据和评估各 8×200 个行动的极端上界已接近总窗口，实际完整局通常较短；若不足，保留完整与未完整结果并报告，不延长截止。第一次新窗口先验证当前端口公式及真实 native prepare→Python→trained JS 链，再进入连续拟合/评估；复用此前实际恢复与监督证据，只补尚缺的实际接缝，不开展新一轮泛化防御工程。

开发阶段五项 Node 回归通过，含旧 g5 合成候选的一次真实先验计算、零模拟不造 visits、新数据转换实际进入准备器、v4 规则与恢复；见 NATIVE-C-PILOT-INTEGRATION-20261118。它们不代替本计划的新 g11 训练与完整对局。
