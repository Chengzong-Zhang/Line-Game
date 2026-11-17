# Arena 与 Windows 监管最终独立复审（2026-11-17）

对以下固定源码快照进行只读复审，并核对现有有界测试收据；本审查未自行启动训练、性能任务或真实对局。**原六项缺陷在所述范围内已有实现和针对性证据；本次两局筛错的源码与恢复门可有条件通过。** 实际启动前仍须单独核对最终 job 的截止时间、命令、运行目录及完整 identity_files；本报告不是对尚未检查的 job 的放行证明。

## 六项处置

1. **缺失 checkpoint：通过。** arena 在缺 checkpoint 且已有 progress、summary 或已计入监督进度时拒绝（`run-ai-baseline-arena-20261117.mjs:298–332`），不覆盖原证据。直接 fixture 移走 checkpoint，检查 78 与原证据保留（`verify-ai-baseline-arena-20261117.mjs:97–126`）。首次尚未落盘且无已完成证据的启动仍可从空状态开始。
2. **host 死亡与旧 worker：Windows 范围通过。** guardian 持有 Job Object，创建 worker 时原子分配且先挂起，恢复前复核 host 与取消状态，清理整棵作业树（`windows-job-guardian-20261117.ps1:60–81`）。host 存活时取得自身创建 FILETIME，guardian 对打开的句柄核对精确 64 位创建时间、PID、镜像和存活状态（`supervise-three-player-job.mjs:115–135`，guardian:50–59），关闭了此前指出的 PID 复用窗口。伪造创建时间被拒绝；短 fixture 还覆盖 host、guardian、worker 的强杀、启动时中断、后代清理与恢复。没有强制复现实际 PID 复用，也不证明所有系统时序、系统重启或 Unix 进程树行为。
3. **恢复重置预算：本次 job 必须具备固定绝对截止。** `supervise-three-player-job.mjs:70–72,255–265` 对提供 `absolute_deadline_epoch_ms` 的 job 将其绑定入 job 身份，显式恢复不延长它；短 fixture 覆盖过期后 resume。没有该字段的旧 job 仍按兼容行为续期，不能用于声称本次固定总预算。预算检查依赖系统时间与轮询，清理也需要时间，不构成实时零延迟硬截止。
4. **响应与接受计时：范围明确。** arena 记录 Worker 响应、验证、落子、落子后状态和接受总耗时（`run-ai-baseline-arena-20261117.mjs:91–115,490–514`），并记录接受是否超过响应预算。10 秒限制针对响应；同步接受工作无法强制中断，且不包含真实浏览器渲染，不证明 PC 或手机端到端 10 秒硬保证。
5. **失败结果语义：针对原缺口通过。** arena 对失败状态核对终局/截断边界、当前行动方、timeout 判负及 winner，并拒绝明显短于预算的 timeout（容许计时器 2 ms 单侧精度余量；arena:381–400）。直接 fixture 包含自洽封口但行动方、胜者或 timeout 时间矛盾的反例，以及合法边界。封口是损坏检测而非防篡改证明，也不意味着能从 checkpoint 重建每一种 Worker 失败的真实成因。
6. **身份：约定范围通过，非完整机器环境冻结。** 固定调用路径静态依赖、`web/package.json`、Node 可执行文件和配置进入身份；记录 Node 版本、架构、平台，拒绝非空 `NODE_OPTIONS`、`NODE_PATH` 和 Node 执行参数（arena:158–181,282–297）。监管器另绑定自身、guardian、PowerShell 和 Node 文件（supervisor:83–88）。PowerShell Add-Type 的编译器、.NET 程序集、操作系统和其他环境并未完整冻结；若策略/规则变化，动态导入可达性须重审。最终 job 必须包含 `sources()` 全部路径、配置及包装入口，并使用受核验的 Node 可执行文件。

## 快照与证据

SHA-256：arena `6f3b3f3b80630658302ded5c0813782d0c7694a2ac88390cd456e95ece9fda3b`；配置 `c2eb0626a8a14eefd1cfff6918ee6ba494f4ff9075caf548704520839498e5a2`；arena 直接测试 `4ab8d8f891fce7e0425fbc4c60badaf651b882f5bd5cf9bc0d7c5ef940e73fc9`；arena 监管集成测试 `60d9a23953192ea783ead6352af1d80391c1644df73497f6485e041db750f349`；监管包装 `c9aa523fdd126331060015470b327d59543f0ee38d5473c5712e5cb0d64cba2e`；监管核心 `177db73fdb778f2e25589a0f98d6e70b6b7bee7b4a070451518306b039f1d325`；guardian `22d5070a7a106772768a5ea8ee231563f7b1d8b5206094d1d3ef93e9d3a3dd82`。

- `node web/web前端/tests/verify-ai-experiment-recovery-20261117.mjs`：Windows 通用 fixture 25 项通过，详见 [FILETIME 收据](RECOVERY-WINDOWS-FILETIME-20261117.md)。审查时逐项核对其七个文件哈希与当前字节一致。
- `node web/tools/verify-ai-baseline-arena-20261117.mjs`：退出 0，8.040 秒；`node web/tools/verify-ai-baseline-supervisor-20261117.mjs`：退出 0，9.212 秒，注入杀 worker 后两次 attempt 完成。原始收据在 `working/tmp/high-level-ai-20261117/arena/final-integration-v2-20261117/`。前者与后者均是确定性 PASS fixture，后者走实际 arena 与监管入口，不是实际 AI 对局。
- 这些测试在修复后执行；测试结束后核心监管与 guardian 哈希与冻结值一致。原始测试收据本身未记录全部文件测试开始时的独立哈希，故不能将这一点扩写为测试前后全依赖闭包的独立证明。

两局 g11 仅用于检查运行管道与记录；Worker Minimax 对 Greedy 的双方还包含公共战术覆盖，不能称纯策略比较或棋力结论。实际试运行、产品准入与正式研究结果均须分开记录。
