# Defense quality pilot 1：开发比较只读核验（2026-11-19）

**结论：**8/8 自然终局，候选 8 胜 0 平 0 负；总分 8/8、对 incumbent 2/2，达到预定 ≥6/8、对 incumbent ≥2/2 且全部自然的内部选择门槛。development-decision 标记 `replace_internal_best=true`、`runtime_admitted=false`；cycle checkpoint 的决策与之相同，best 指向候选。仅为内部选择，未完成独立强度或产品准入。

| 对手 | 候选座位 | 黑方面积 : 白方面积 | 结果 | 行动数 |
|---|---|---:|---|---:|
| 父模型 d0 | BLACK | 25 : 20 | 胜 | 59 |
| 父模型 d0 | WHITE | 1 : 55 | 胜 | 23 |
| Minimax 请求深度 3 | BLACK | 16 : 10 | 胜 | 28 |
| Minimax 请求深度 3 | WHITE | 8 : 30 | 胜 | 51 |
| Minimax 请求深度 4 | BLACK | 12 : 4 | 胜 | 10 |
| Minimax 请求深度 4 | WHITE | 6 : 39 | 胜 | 19 |
| model-free gail-all-sizes | BLACK | 12 : 3 | 胜 | 12 |
| model-free gail-all-sizes | WHITE | 5 : 58 | 胜 | 23 |

`summary.json` 的 terminal=8，truncated、timeout、error、identity-error、no-result、illegal 均为 0；checkpoint 对应 8 局结果与 summary 一致。该结果取自记录，未重新执行棋局。请求深度不等于实际完成深度；summary 的 effectiveDecisionMs 对两个 Minimax 均为 5000ms。按 checkpoint 每步 `searchStats` 聚合，深度 3 对手共 38 次行动：26 次记录 `completedDepth=3, partial=false`，12 次为 `completedDepth=0, partial=true`；深度 4 对手 13 次行动全部记录 `completedDepth=0, partial=true`，并非每步完成深度 4。上述均为 worker 实录字段的统计，并非对搜索深度的独立证明。

候选 SHA-256 `b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637`；父模型 `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15`。开发集均为同一个无前缀 canonical 开局，样本量仅 8，不能作为独立强度结论。训练配置把旧 r2-eval-1 至 4 前缀列入 train；因此旧 32 局不能作为新模型独立评估。拟合验证另见同目录 FIT-REVIEW，不在此重复认证。

## 封口、完成和进程

- plan 中 dev-spec、config、job 和 compute-window 四项 SHA-256 均与文件实算一致；summary 记录的 78 个 sourceHashes 及 spec 的 78 个 source_pins 分别与当前文件实算一致。job 列出 89 个 identity_files，summary 并不覆盖其中 11 个，因此不能把 summary 的 78 项当作完整 job 身份文件审计。
- summary 的 configHash 和 runtime/sourceHashes 重算得到 arena identity `69eaa7a6dd471cb5bba54981e1eafe0d069bc7f8409ae1f7b69bb8f34057c31f`，与 checkpoint/progress 一致；dev checkpoint 和 cycle checkpoint 的内部 integrity 按 JSON.stringify 的 SHA-256 重算一致。decision 中的 checkpoint 文件哈希和 replay manifest 哈希实算一致。没有重算 supervisor job identity 的全部算法，也未独立检验每步行动。
- dev worker 退出码 0，完成于北京时间 03:53:36.026；dev supervisor COMPLETE 03:53:36.658；outer COMPLETE 03:53:38.689，均早于 04:40:00.277 原截止。outer progress COMPLETE 830 单元；dev progress COMPLETE 8/8、233 单元。时间来自持久收据，非独立计时证明。
- 2026-11-19 21:27 北京时间只读 CIM 同时按历史 PID 35764、58152、45472、57764、42156 和任务路径查命令行，未发现相应旧 supervisor/worker；匹配项仅本次查询进程。该观察只代表查询当时。
- 在 `working/tmp/high-level-ai-20261117` 下递归查找 `defense-quality-transfer-screen-1` 未发现目录；协议自身也标明尚未运行。当前证据不支持其已生成或运行，也未补跑。

## 核验命令和限制

工作目录为此 worktree 根目录；只读取 JSON、文件哈希、源码及 CIM。主要命令：

```powershell
$p='working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277/defense-quality-pilot-1'
Get-Content "$p/g001/dev/summary.json", "$p/g001/development-decision.json", "$p/g001/dev/plan.json" -Raw
Get-FileHash "$p/g001/dev/checkpoint.json", "$p/g001/replay-1/manifest.json", "$p/g001/dev/config.json", "$p/g001/dev/job.json", "$p/g001/dev-spec.json" -Algorithm SHA256
Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -in @(35764,58152,45472,57764,42156) -or $_.CommandLine -like '*defense-quality-pilot-1*' -or $_.CommandLine -like '*defense-quality-transfer-screen-1*' } | Select-Object ProcessId,Name,CreationDate,CommandLine
Get-ChildItem -LiteralPath 'working/tmp/high-level-ai-20261117' -Directory -Recurse -Filter 'defense-quality-transfer-screen-1'
```

这是元数据/哈希与聚合结果核查，不是原生重放、恢复演练、泛化验证或产品验收。没有启动搜索、推理、训练或对局，也没有修改原始执行树。配套 JSON 给出具体文件哈希和逐局结果。
