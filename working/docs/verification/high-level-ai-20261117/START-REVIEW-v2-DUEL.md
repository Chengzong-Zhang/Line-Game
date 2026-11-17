# 产品双人规则筛选任务：启动前独立静态复核

复核于 2026-11-17 19:41 UTC 左右；范围为配置、身份和调用路径的只读检查，未运行模型、浏览器或对局。未发现启动身份方面的阻断。此次筛选属于 20 局试验，不代表强度排名或产品准入。

- 协议中的 job 对象与 `screening-v2-duel-M1UPbq/job.json` 完全相等；job SHA-256 为 `97cb6c8d917d27a24ab7d80b213ffde2bf00b7256a6e1024dd6833b994224295`。协议中的 config 对象与实际配置完全相等，配置 SHA-256 为 `a6416c26588f8f934d07a5b8f2ddad6aeca09828e8b81d4d3d3374e2a78f721b`。
- 协议 66 项 source hash、4 项 auxiliary hash 与实际文件字节全部相符。除仓库外 Node 可执行文件及五个未纳入该提交的本地 `.f32` 模型权重外，核对文件字节与 `2bb3f308d0360fc7433fe69e8d63f3527beb07f9` Git blob 一致；五个权重各自 SHA 已列入 sourceHashes。后续复现须保留对应权重。
- 配置为 g11、双人、三角棋盘、`territory-v3`、classic 根模式及 `duel-first-unprotected-v1`。DQN、SAC、PPO、GAIL、GAN 各与 Minimax 深度 3 对弈，在 a/b 两种开局分别交换黑白，共 20 局。
- job 的总时限、worker 时限均为 3600 秒，绝对截止时间 `2026-11-17T20:39:40.403Z` 与协议一致；重启次数和无进展退出次数均有界。
- `run-ai-baseline-arena-20261117.mjs` 从历史 `neural-posttraining-data.mjs` 仅导入文件、哈希和租约辅助函数，静态调用路径未发现启动训练；该历史数据入口自身拒绝新训练。
- supervisor 的 `loadJob` 自动将自身、Windows guardian、PowerShell、Node 加入冻结身份，并在执行前检查；通用 supervisor 和 guardian 虽未显式列在 `job.identity_files`，其实际哈希与协议 `auxiliaryHashes` 一致并被上述机制绑定。wrapper 和 verifier 也列在 job 身份中。

本复核不证明运行完成、正常终局或恢复生效；应按冻结验证命令检查实际产出及状态，区分部分试验与完整结果。
