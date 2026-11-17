# B 方案独立静态审查

审查范围：隔离神经策略拟合的数据身份、检查点、进程监督、编码和数值参考。仅阅读源码和已有测试设计；未运行模型、GPU/CPU 测试、浏览器或新恢复演练。审查的是并行修改中的快照，不能当作后续修复版本的验收结果。仓库 HEAD `2bb3f308d0360fc7433fe69e8d63f3527beb07f9`；以下为阅读时的文件 SHA-256：

| 文件 | SHA-256 |
|---|---|
| `web/tools/train-defensive-policy-v1.mjs` | `4d1626b43ee1a6d306f9cc7b85b0d9b505150105a10f3d837269199cdbed4ede` |
| `web/tools/defensive-neural-prepare-v1.mjs` | `556b404c97ef9a15c21635431e7af073f34b923b6f21ba44818b10931b36ae91` |
| `web/tools/defensive-neural-encoder-v1.mjs` | `2349bab5f349fb7a4162de3f4d65510efcec972b039dd8524a91d196fa9ceca7` |
| `web/tools/defensive-neural-inference-v1.mjs` | `3186c48ef55c2913b3101bc1186c7a6851eae2af4499dcdaa1c6959167099889` |
| `web/tools/train_defensive_neural_v1.py` | `33e3a5044031fd18fff79f5f0a7433274dbae900f524636ebfcc6006d1813a1c` |
| `web/tools/verify-defensive-neural-v1.mjs` | `a01fad532bd8908971f72acac7ed225776b6a7e4013191b9fe0c937c48248a49` |

## 需修复和验证

1. **候选封口未在 Node 最终收据前检查。** 上述 fitter 第 169–185 行读取 `candidate.json` 后取 `.body`，核对 identity/config 和 progress，再对整份文件计算 hash 并生成 fit receipt；但未核验 Python `{body, sha256}` 的封口。若一个权重数字在 Python 写入后发生仍保持合法 JSON 的损坏，旧封口不变，元数据仍匹配，当前代码可能给受损权重签发 receipt。对文件重新计算 SHA 只会记录受损后的字节，不能证明与 Python 封口一致。Python 在恢复时 `read_record` 会检查封口，但首次 Node 完成分支不会。已通知作者；其确认修复中。须以 Python 自身 canonical 序列化语义验证并绑定结果，加入坏封口负例；不能假定 JS 浮点 JSON 文本等同 Python。
2. **现有拟合恢复对照没有跨越优化更新。** `neural-start` 设 `max-new-units=1`，两条样本下只准备第一条；`neural-resume` 一次完成剩余样本和全部 3 次更新。因此已有设计中的 `neural-compare` 覆盖准备恢复后的权重相等，不证明训练过程中模型、Adam 和 RNG 恢复。长训练前应在至少一次但未全部优化更新完成后，实际终止受监督 Node→Python 进程树，恢复并与同环境无中断对照；还需检查旧子进程退出、进度不重复。GPU 路径也需针对拟使用环境验证。已通知作者；测试须在正在运行的 arena 窗口后串行安排。

## 已观察的实现与边界

- 数据由指定 defensive manifest 及 sample 加载：源码和数据字节绑定，准备新单元前调用 `assertSourceBoundDefensiveSample` 重新核验教师结果；编码后的逐条单元、checkpoint 和 progress 有完整性封口、前缀检查与原子提交。提交后、前缀记录前中断可采纳一个已完成单元。前后再次检查输入及准备记录；这些 hash 用于意外损坏检测，并非不可信本地攻击者下的真实性证明。
- Python checkpoint 包含模型、Adam optimizer、CPU RNG、全部 CUDA RNG、单独 CPU 抽样 generator、step 和训练 identity。训练 identity 覆盖 config、编码行及 Python/Torch/CUDA/cuDNN、设备、解释器 hash 等部分环境身份；恢复从 checkpoint 重载状态并处理 progress 落后。该静态观察不能替代实际故障演练，也不证明所有驱动、库、操作系统环境被完整冻结。
- Windows guardian 以 Job Object 创建 worker 并启用 kill-on-close；默认子进程继承 job，Node 启动 Python 不请求 breakaway。已有通用恢复测试设计覆盖 Node→Node 和 Python→Python 子进程树清理及重启；这不是此 B 训练器的 Node→Python 加 PyTorch 优化恢复实测，不能据此宣称后者已通过。
- parity fixture 以 **两个 g5 测试样本**的相同离线 observation 输入独立 JS 与 Python 前向计算，比较 logits；并验证该 fixture 由重建引擎生成的 live 编码一致及不修改引擎。这个对照两侧均复用了标签中的动作特征；`encoder-live` 则使用人工零向量。虽然源数据核验会以 `fastPolicyCandidates` 重算特征，fixture 尚未证明浏览器实时路径独立产生这些 17 维特征及 PASS。它不能证明生产 g11 数据域覆盖、浏览器实际调用入口、不同端 encoder、完整规则或强度一致。当前离线推理文件明确标注非产品 AI，仅接受已编码 observation；未发现产品浏览器 AI 路径接入该候选。候选 `runtime_admitted: false`。
- 网络特征未完整编码历史；原生合法 mask 使用当前历史，但相同观察和 mask 下仍不能区分其他历史差异。完整状态用于规则与合法性，不能声称神经特征能区分全部完整状态。
- 数据资格重核预算 `verification` 纳入配置和准备 identity；相同 run 改核验预算会拒绝原 checkpoint。运行前应选足预算并固定，变更预算是新身份，不能在报告中声称支持无损调整后原地恢复。

以上是静态审查及测试设计分析；尚无本次 B 方案运行成功、训练效果、产品准入或浏览器一致性的结论。

## 修复后只读复核（未运行）

作者随后调整代码，审阅时六文件 SHA-256 依次为：

| 文件 | SHA-256 |
|---|---|
| `train-defensive-policy-v1.mjs` | `178fa0869b13cb94f8c24cf7e4d045cd8e0a723af0d71a5c0bc24c626584d72b` |
| `defensive-neural-prepare-v1.mjs` | `556b404c97ef9a15c21635431e7af073f34b923b6f21ba44818b10931b36ae91` |
| `defensive-neural-encoder-v1.mjs` | `2349bab5f349fb7a4162de3f4d65510efcec972b039dd8524a91d196fa9ceca7` |
| `defensive-neural-inference-v1.mjs` | `3186c48ef55c2913b3101bc1186c7a6851eae2af4499dcdaa1c6959167099889` |
| `train_defensive_neural_v1.py` | `f6c212373118841890448447dc9318f95482bad52b9cb63f18a007ed32823ff8` |
| `verify-defensive-neural-v1.mjs` | `53f65683753a45ae0754e0e85049a9a7fb7f19762623e90b6d27202a0a2b4880` |

1. Node 将拟写 receipt 的 candidate 原始字节传给 Python，后者以 Python canonical 核验 `{body, sha256}` 并严格加载有限张量；Node 对比返回的原始字节 hash 和 identity，并重新检查候选文件后生成 receipt。新增故障用例修改权重但保留旧封口，预期拒绝且不产生 receipt。就原先静态缺口而言修复路径完整，负例尚待执行。
2. CPU/CUDA 测试分别生成以真实训练目录为 supervisor runRoot 的直接训练任务；Python 第一次更新持久化后确认自身和 Node 父进程处于命名 Job Object，再终止父进程，保留 step-1 快照和证明。比较阶段要求 supervisor 首次退出已观察至少三个 progress unit、第二次完成、Python 以自身 canonical 同时核验 proof 与 checkpoint，然后与同设备未中断权重比较。早期版本曾把 Python `{body, sha256}` 误交 JS 扁平 `integrity` 解封，以及监督器仅读取外层 fixture 进度；本快照分别通过 Python 联合检查及直接 worker 结构解决。仍须实际执行 CPU、CUDA 及进程退出检查；结构审阅不等于演练通过。
3. parity 设计现从重建引擎独立调用 `fastPolicyCandidates` 并补 PASS，对照训练编码；仍是两个 g5 离线样本。encoder 对节点端点和线点状态检查所保留的逻辑边，符合其避免使用被切断边的目的；真实 g11 浏览器入口、完整历史表示、运行速度和产品强度尚未验证。

随后实际运行发现 Windows 默认 stdin 编码无法正确解码 UTF-8 中文路径。修正后的 Python `885212439c54a45434596607cba7ae86cdc131dbe71910c41ca31b3d97e3f3a7` 在拟合、candidate 验证和 checkpoint 检查三个入口均从 stdin 原始字节以 strict UTF-8 解码；测试 `a5acb16b6f30019194b4b8e1566e12e5dcf12bbe9115ea9fc665bbb264fa777f` 新增强制 ASCII/surrogateescape 管道环境的训练阶段。此次仅静态检查修复，重跑结果由实际执行回执报告。
