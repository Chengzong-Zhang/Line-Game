# 真人对战实验包 v3 构建证据（2026-11-22）

状态 **BUILT_NOT_BROWSER_VERIFIED**；模型 `b76…5637`。包版本 `de6e4757bf55002594fc208a98332b6b3891ebd6f9f0dbae591ba8fa685d3665`，位置 `working/tmp/high-level-ai-20261117/native-pv-play-lab-v3/de6e4757bf55002594fc208a98332b6b3891ebd6f9f0dbae591ba8fa685d3665`；入口 `working/tmp/high-level-ai-20261117/native-pv-play-lab-v3/de6e4757bf55002594fc208a98332b6b3891ebd6f9f0dbae591ba8fa685d3665/web/tools/relation-play-lab-20261118/index.html`。完整模型、包和来源哈希见同目录 JSON 与本地 `build-receipt.json`。

v3 worker 采用已校验的 `native-policy-value-trained-inference-v2.mjs`：构造时校验和保留私有权重，后续评分不再重复校验权重；搜索仍采用 `native-policy-value-search-v1.mjs`。复用 v2 app、budget、transaction，配置独立 storagePrefix `lifeline-native-pv-play-lab-v3` 与 sessionFormat `lifeline-native-pv-play-session-v3`。搜索上限 7500 ms、1024 次模拟、2048 节点、深度16，proof 75 ms、cPuct 1.4、priorMix 0.05；主线程动作截止10秒。builder 输出只包含完整性证据，不代表实际端到端延迟达到这些上限。

从仓库根目录执行的构建命令（PowerShell；包目录已存在时拒绝覆盖）：

```powershell
$f=Resolve-Path -LiteralPath 'working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277/defense-quality-pilot-1/g001/fit'; node web/tools/build-native-pv-play-lab-v3.mjs --candidate (Join-Path $f 'candidate.json') --fit-receipt (Join-Path $f 'fit-receipt.json') --candidate-sha256 b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637
```

独立静态核验逐一匹配 **139 个资源**的大小和 SHA-256，核实离线 worker 的资源绑定与 **33 个模块**的浏览器 import 闭包；实际闭包含训练推理 v2 与搜索 v1，不含训练推理 v1。`build-receipt.json` SHA-256 `516a87100c1a373c07ac6c49587ee5618c77eaf64b8f3f3cd5670478fe40d9b0`；`offline-manifest.json` SHA-256 `ea8c0fa444229366162c09af728bc9a39a367d0c3a3d62c314530c5d722ecc62`；`offline-worker.js` SHA-256 `a0dd50f51949f0c8cad173cd1970e2e3cbe886beb9cada7e4338a44c55714a1c`。

实际运行的轻量验证，退出码均为 0：

- `node web/tools/verify-native-pv-play-lab-v3.mjs`：`PASS_V3_SYNTHETIC_WORKER_CONSTRUCTOR`。
- `node web/tools/verify-native-pv-play-lab-v2.mjs`：`PASS_PURE_WORKER_FIXTURE`。
- `node web/tools/verify-native-policy-value-trained-reference-v2.mjs`：`Constructor-only checks and structural forward comparison passed; no scores called.`。
- `node web/tools/verify-native-pv-play-lab-v3-package.mjs --build-dir 'working/tmp/high-level-ai-20261117/native-pv-play-lab-v3/de6e4757bf55002594fc208a98332b6b3891ebd6f9f0dbae591ba8fa685d3665' --version de6e4757bf55002594fc208a98332b6b3891ebd6f9f0dbae591ba8fa685d3665 --candidate-sha256 b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637`：`PASS_STATIC_V3_PACKAGE`。

合成权重测试调用 v2 工厂构造但不调用 scores；在模拟 Worker 中核对身份、固定预算、过期、重复请求等协议，并核对关闭/后台与超时取消守卫。v2 事务测试覆盖迟到落子、终局 PASS 和恢复失败等回滚。构建对真实 b76 只解析、哈希和校验权重，没有进行真实模型评分。

未运行真实模型推理、新对局、训练、浏览器操作或手机验收；没有实测提速、棋力提升、产品准入或发布结论。v3 的独立 session verifier 与浏览器核验属于后续单独工作。

核验器后续调整：显式要求 `--candidate-sha256`，同时核对清单、构建收据和实际模型文件；新版核验器 SHA-256 `beced73070b7b0601449c859a76c996ab2353124a94b76ffda4d9e4b7b170853`。上述 b76 命令实际退出码 0；缺少参数及错误哈希分别以退出码 1 拒绝。包 receipt、manifest、offline worker 哈希均未改变。

后续接续：独立v3 session verifier和新窗口浏览器验收准备入口已由另一位Terra实现，见MIGRATION-V3-INTEGRATION-REVIEW-20261122.md末章。它们通过语法/静态及合成验证，尚未真实运行浏览器或AI；本包BUILT_NOT_BROWSER_VERIFIED状态不变。
