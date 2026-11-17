# 五模型配对筛选：启动前独立静态审查

2026-11-18；当前目标为 g11/territory-v3/classic，五个既有 model-free 模型对 Minimax depth 3；共两个固定前缀、每个模型每个前缀交换座位，共 20 局。本人只审查源码、配置及测试源码；未运行对局、模型、测试或浏览器。当前结论针对下列源码字节，配置与监督 job 尚未最终冻结。

## 结论

**源码静态复核未发现阻止有界筛选的确定性缺陷；在最终字节通过待复跑的开局/旧 schema 回归且单一监督 job 冻结统一 60 分钟上限后，可启动隔离 pilot。** 该结论不要求用户再选择 A/B/C，也不授权 C 产品造数或训练。受监督实测、独立重放、棋力和手机表现仍待实际结果。

- 20 项 schedule 恰好覆盖五个模型、两个前缀和黑白两种座位；前 10 项使每模型先获得一个完整配对，后 10 项覆盖另一前缀。人工开局 A/B 不是随机样本，顺序与选局限制对模型比较构成偏差；截止时只报告实际完成的配对及单局，分别列超时、非法、worker 错误、未开始和截断，不能据此宣布冠军。
- `prepareOpening` 以原生规则顺序验证行动方、合法性、非终局，并记录逐步 before/after 和含 `historyHashes` 的完整序列化状态；恢复时从前缀和已保存动作重新执行，校验前缀 proof、赛程 ID、行动方、profile、模型请求/回包和来源。相同前缀的换座对局从同一原生状态起步。前缀两个动作与后续 `maxPlies` 分开计数。
- v3 扩展 schedule 与身份校验；v1/v2 不带 opening 时保留两局和原索引的代码路径。运行器、配置、模型及传递源码的 hash 进入身份，旧版本的冻结运行不应在修改后的源码身份下续跑。真实模型动作需检查受限 fetch 权重哈希、策略、READY/RESULT 身份及落子合法性；公共战术/赢棋 PASS、部分搜索和最终 fallback 的来源应分别呈现。
- 目前审查到的短 fixture 按作者报告，已在同一 runner 字节上完成监督强杀后恢复；最终格式化后的开局/旧 schema 回归由作者重跑中，非本人独立执行。监督 job 当时尚未生成，故不能把源码审查写成实际截止、进程退出、pause/stop 或完整对局已验收。最终 job 应固定 config/完整动态源码闭包/模型/Node/监督组件身份和首次启动时的绝对截止，重启不能顺延；保留实际启动、退出、已完成单元及原因。60 分钟含初始化，Worker 内部约 5 秒和响应 10 秒不证明任意手机的端到端硬时限。

## 审查字节 SHA-256

- runner `web/tools/run-ai-baseline-arena-20261117.mjs`：`7c494b227fbc08b35e3ab468ceb08207c9c9a5318554663249a04666515e43e9`
- schedule 配置 `web/tools/configs/baseline-screening-arena-v3-draft-20261118.json`：`fa1033b8b08d4ede858021af1cac2a30503bf3089f85d63fd4a5f28420a35f5c`
- 重放 verifier `web/tools/verify-ai-baseline-screening-20261118.mjs`：`f42c06d1e3300c0ec08d776b3afdd4abdd15dcfdb23465e8ecf2c9c6cbe4ef97`
- 开局 fixture `web/tools/verify-ai-baseline-openings-20261118.mjs`：`ac95b456ad13c144b6eb3046940a8b809ff97902583f4369ef20c5b8066405cb`
- 监督强杀 fixture `web/tools/verify-ai-baseline-scheduled-supervisor-20261118.mjs`：`44d188a62e9b0414c10d3a104e33eea551ce61550decdd0f9ceb248919a506a8`

## 最终字节复审与作者报告

作者随后冻结 LF 版本；本人重新读取 runner 差异并核对以下 SHA-256，与作者提供的值一致：

| 文件 | SHA-256 |
| --- | --- |
| `web/tools/run-ai-baseline-arena-20261117.mjs` | `eb2421e15b54718a71ae62ceab3ba608043b476c9660ed3771d37076dade0ad1` |
| `web/tools/configs/baseline-screening-arena-v3-draft-20261118.json` | `fa1033b8b08d4ede858021af1cac2a30503bf3089f85d63fd4a5f28420a35f5c` |
| `web/tools/verify-ai-baseline-screening-20261118.mjs` | `83c002ba5ba1e7f9aabc0021feef6af88a4d15a8de99d2a63354392d1f78590e` |
| `web/tools/verify-ai-baseline-openings-20261118.mjs` | `faf3841e55bcd4554a484fda40feed47814963c2f98d18e51fe20ca849f494ba` |
| `web/tools/verify-ai-baseline-scheduled-supervisor-20261118.mjs` | `3a09d83fbbcbefee1eb0d1f0db6279d5db45a8b6996c43111913f514ed49f731` |

相对初稿 runner 补充：多于两个 profile 时必须显式 schedule，避免未列 profile 被默认计划静默遗漏。作者报告最终字节上 v3 真实 DQN/Minimax2 Worker、原生前缀与指定赛程的监督强杀恢复退出 0（8.33 秒，实际完成两局均按配置截断），开局/映射 fixture、v1 恢复、v2 真实 Worker 恢复均退出 0。本人未重复运行这些测试。该短演练不是 20 局自然完成或棋力比较；真实 v3 checkpoint 的独立 verifier 重放与正式监督 job 身份仍待单独收据。

## 启动前冻结 job 复核

最终 checkout HEAD `5048c6598322241dbe40ab205042feb476df67a9`。本人只读核对 `BASELINE-SCREENING-PROTOCOL-v1.json` 与本地 `screening-v1-43RVjF/job.json`：嵌入的 job 与实际 JSON 对象一致；66 项 `sourceHashes` 均重新计算 SHA-256 匹配，全部包含于 job 的 68 项 `identity_files`，不包含防守教师、coverage 或产品造数入口。现行 config 与协议内对象一致，SHA-256 为 `fa1033b8b08d4ede858021af1cac2a30503bf3089f85d63fd4a5f28420a35f5c`。20 项赛程恰为五个既有模型对 Minimax3、两个开局、双方换座各一次。

job 使用统一绝对截止 `1794943619434`（2026-11-17 19:26:59.434 UTC），max wall 和 worker wall 均 3600 秒，配置有限重试；核对时距截止约 58 分钟，不会因后续重启延长。job 文件 SHA-256 `870ec36429a846774bad9718092aa56e6a12375a7876794ae77f4e2cf9b8f16d`。作者报告真实 v3 DQN/Minimax2 强杀恢复 checkpoint 经独立 verifier 退出 0、0.91 秒，8 动作、10 单元、两局截断；本复核未复跑。当前没有新发现的启动静态阻断，可按已冻结范围启动监督 pilot；是否真正启动、完成或达到截止须以现场独立监督/结果收据为准。
