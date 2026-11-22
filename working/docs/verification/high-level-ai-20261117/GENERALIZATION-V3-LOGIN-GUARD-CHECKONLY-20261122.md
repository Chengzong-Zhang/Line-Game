# V3 登录恢复 guard：CheckOnly 合成端到端回归

- 执行时间：2026-11-22 13:35:07（北京时间）。
- 命令：`node web/tools/verify-generalization-login-v3-checkonly-20261122.mjs`。
- 结果：退出码 0，37 项通过。
- 完整本地收据：`working/tmp/high-level-ai-20261117/guard-checkonly-synthetic-1795325644520-ce12aec7/receipt.json`。
- guard SHA-256：`000b55db057da0ae081d9df724c673fa5bc8deb6a41b8550cc56c2aff9cdd7ce`；与此前 guard 收据一致，代码未修改。
- 测试 SHA-256：`71dd07af5f4bfffb2dfb54416d9b8fea48c55fca9cc13097714248e2f020537d`。
- supervisor v2 SHA-256：`96fd4bfbc937e701b6a4bf0c0ee4ec9e269ab7a1ffce47f4881fc55ff9605e22`；loop v3 SHA-256：`bf3d836a08d93399d66a4e01e8908d8ccd7179e9a4732a144d666edc73ada52f`。

测试从单独 scratch 目录构造合成 grant、job、父子 sealed 状态与源码绑定，直接传真实命令行参数并始终启用 `-CheckOnly`。合成 loop 配置明确缺少 `best`、`fit`、`replay` 等必填字段，无法通过实际训练入口检查。有效父任务、有无子任务返回 `RECOVERABLE`；另对窗口、grant、job、配置 hash，时间、scope、10 小时上限，授权绑定、source pins、只在 job 身份闭包内的文件漂移、模拟 Node 摘要变化、worker identity、父子 seal/身份/截止、父子 STOP/PAUSE、终态和循环状态做反例，均按预期阻断。junction 路径被拒绝；一个只运行定时空循环、以 supervisor 路径和 job 作为普通参数的无害 Node 进程被识别为活 supervisor，随后终止；未运行 supervisor 文件。

这是检查模式的端到端文件与进程匹配验证，不涵盖实际登录、启动前二次校验竞态、任务注册、监督进程启动或长任务恢复，也没有创建真实授权窗口、训练、模型推理或对局。假窗口与结果保存在独立本地临时目录，并非运行授权。
