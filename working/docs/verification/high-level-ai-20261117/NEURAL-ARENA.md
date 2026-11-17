# 双人神经模型接入：v2 待验证

本版本复用原生引擎、真实 AIWorker、原有对局重放、原子 checkpoint、租约及 Windows 监督机制；不训练、不改变教师契约、不晋升模型。配置 `web/tools/configs/ai-neural-arena-20261117-v2.json` 是两种模型各一个动作的集成样例，不是强度筛选协议。可配置两个 research manifest 中的 12 个 neural-puct 模型（含 simulations 和 cPuct），以及 model-free manifest 中的 5 个模型。

每步创建新 Worker，十秒上限从状态准备前开始，到 Worker 响应为止，包含进程启动及冷加载；同步动作验收另记时间，不能强制中断。预检查在计时前校验清单、选择的权重哈希和张量布局；Worker 仍重新加载并验证精确文件 URL，拒绝其他文件和网络。每步保存实际 RESULT 的 modelInfo、searchStats、tacticalInfo、READY、最后的 progress 和加载收据。model-free 的 Worker 原样返回 `modelInfo: null`；其来源证据是绑定请求 ID、模型 ID、清单、权重哈希和 Worker 实际读取收据，而非 Worker 自报身份。终局 PASS、部分搜索、紧急 fallback 和战术 overlay 均可能影响实际动作，不可把每一步描述为纯模型预测。

三个 legacy research 模型原有路径在存在合法落点时不提供一般主动 PASS；九个 transfer 和五个 model-free 的 PASS 能力需另行核验。本次不修改模型行为。territory-v3 下兼容运行本身不能证明该规则下的模型强度。

v2 来源闭包遍历可达的所有字面量静态及动态模块（包括 Worker 内其他分支的模块，故绑定范围比实际双人请求宽），并绑定三个完整清单、选中权重、Node 和配置；恢复时复核轨迹及神经动作的来源与身份。失败或超时保留可用诊断，不静默降级。旧 v1 的冻结协议和结果不变；由于入口源码改变，旧 source-bound checkpoint/verifier 对当前源码拒绝是预期行为，历史复现使用原始 HEAD `803273a1645a71debc43c8bb1bab59c3a6104e40` 与其原始工件，不能用当前文件覆盖旧哈希。

2026-11-17 串行短测：旧版直接回归和旧版 Windows supervisor 杀 worker 恢复回归均通过；v2 真实双模型各一步、主动 yield 后 resume、重封口的缺失/错误来源证据拒绝通过。当时的 v2 直接测试尚未验证真实 arena 意外中断与 supervisor 恢复；后续补充演练结果见下文。独立审查待完成。验证命令：`node web/tools/verify-ai-neural-arena-20261117-v2.mjs`；旧版回归：`node web/tools/verify-ai-baseline-arena-20261117.mjs`。任何正式长评估仍须单独验证 Windows 监督、中断恢复及预算。

恢复门补充：现已编写逐字段保留首次行动及 units 的断言，并新增真实神经模型行动后强杀受监督 arena 进程、自动恢复的短测 `web/tools/verify-ai-neural-supervisor-20261117-v2.mjs`。增强测试现已运行：逐字段首行动及 units=4 的直接恢复测试退出 0（3.41 秒）；真实 neural-puct 的监督强杀恢复测试退出 0（11.14 秒），两次 attempt、16 个行动、18 个持久单元，持久前缀保持一致。首次 attempt 的退出收据记录非正常退出且未取消，第二次退出 0；完成后两次 attempt 的 worker、host、guardian 及 supervisor PID 均未存活。此演练仅覆盖该模型、当前环境和 arena 进程强杀，不等于机器重启或全部模型恢复。

配置换行规范为 LF 后重新验证：直接恢复测试退出 0（2.88 秒，配置 SHA-256 `5df5ac950dadd811a817667edbc7bbba6b8af7e3f106caafdf6d981085a0ad5a`）；监督强杀测试退出 0（10.12 秒，2 attempts、16 行动、18 单元），其使用独立生成的 8 ply 配置，SHA-256 `bd6d6b9fd21a7e17d3826b360d0096e431ff4a0bf9cf22b1b745372d4c171228`。首个 attempt 退出 1 且未取消，第二个退出 0，完成后记录的子进程及监督者 PID 均未存活。此前 14.55 秒收据和原配置哈希保留，详见 JSON。
