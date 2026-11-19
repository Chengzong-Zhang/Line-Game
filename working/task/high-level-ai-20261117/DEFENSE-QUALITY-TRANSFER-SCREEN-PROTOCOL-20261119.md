# Defense quality transfer screen：冻结协议（尚未运行）

**状态（2026-11-19）：尚未运行。原十小时计算截止时间已过，当前不得执行 `--prepare` 或启动评估；准备器保留原截止门控，不得绕过。** 这里仅有协议和工具的静态检查，没有生成赛程或完成任何对局。

目标是固定评估 pilot 的 `g001/fit/candidate.json`，无论原 development gate 是否替换 best，均使用同一个候选；对手固定 d0 parent 与请求深度 3 的 Minimax。种子 20261123，生成两个不同的四次实际动作前缀，每个对手各黑白换座，共 8 局。原绝对截止 1795034400277 不变。

准备器只在外层和监督状态 COMPLETE、无活动子任务且剩余至少 15 分钟时调用原生引擎：按 SHA-256 确定性选择当前合法动作（包含 PASS），拒绝提前终局；每个前缀最多 128 次尝试。仅对四动作之后的完整状态排重：与新候选、d0 及其可追溯 native 祖先训练 manifest 中每一条 trajectory 的 genesis 和所有动作后完整状态哈希比较，并排除两前缀相同。再早的 numerical/B 祖先不可在此完整追溯；前缀首手可曾出现，不能称完全独立、随机代表样本或真人盲测。每条轨迹及来源均绑定哈希，实际状态留在 scratch。准备器、报告器和本协议的绝对路径纳入 job 身份文件，三者的路径和 SHA-256 记录在 plan；plan 自身不纳入 job 身份，避免循环依赖。

两个 native profile 均使用搜索 7.5 秒、1024 simulations、2048 nodes、16 深度、外层 10 秒；Minimax 配置请求深度 3、7500ms，但现有 arena 将实际请求限制为 5000ms，完成深度以实际记录为准。赛程复用原生 v6 arena、既有 supervisor/guardian、checkpoint 和 STOP；不自动启动，不改变已运行任务。剩余 15 分钟只是启动门槛，不保证 8 局完成：单步耗时高且每局最多 200 步，遇到超时、故障或截止必须保留 partial，不得报告为已完成或正式强度。今后追加预算须另行授权，并核验 checkpoint 后接续。

准备前可运行 `node working/task/high-level-ai-20261117/prepare-defense-quality-transfer-screen-20261119.mjs --check-static`；门控通过后 `--prepare` 独占写入 scratch 总根下 `defense-quality-transfer-screen-1/{config,job,plan,openings}.json`，只打印 `start_command`，不启动。报告器 `node working/task/high-level-ai-20261117/report-defense-quality-transfer-screen-20261119.mjs --output ABS_NEW_JSON` 仅读取记录、按实际完成状态汇总，不重跑引擎或模型。

最强反方：新前缀只排除已追溯训练轨迹的完整状态，即使八局全胜也可能受开局筛选、座位、搜索预算、小样本方差或已有结构相似性影响；无法独立归因于本次训练，也无法保证泛化或产品准入。准备脚本的纯元数据检查不是原生生成、恢复、计时或八局有效性的实测。准备期间若输入变化、监督 PID 无法确认已退出或截止不足，必须拒绝并保留错误供核查。

来源报告区分轨迹路径数量与不同 SHA-256 数量：前者可能包含不同位置的同内容副本，不能视为独立轨迹数。进程检查读取 CIM 命令行，只有 PID 对应本任务 supervisor 和 job 才认定仍在运行；无法读取身份时拒绝准备。报告分别标记 8 局均自然终局与 8 个结果含失败，后者不称 8 局自然完成。
