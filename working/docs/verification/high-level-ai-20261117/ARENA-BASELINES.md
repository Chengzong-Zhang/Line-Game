# g11 基线对局入口（2026-11-17）

此处是评估工具与短恢复演练，不含棋力结果、训练标签或产品准入。真实完整对局尚未启动。棋盘固定为双人 triangle 11（66 点）、territory-v3、classic 初始根；初始顺序由引擎决定。每组固定两种策略并交换颜色两局；每步使用 Node 线程调用真实 AIWorker，传完整根、历史及当前行动者，核对请求身份和合法性。自然终局使用引擎离散 `area`；截断、超时罚负、空结果、非法动作、身份错误和 Worker 异常分开记录。

`web/tools/configs/ai-baseline-arena-20261117.json` 是待审的 Minimax 深度 2 对 Worker Greedy 路由的两局筛错配置，每局最多 200 步，单决策外部上限 10 秒。Worker 内部将请求时间限制在 25–5000 ms；`summary.json` 记录有效限制。响应预算从状态准备开始，包含序列化、进程创建、加载和通信直至最终消息；`returnedMs` 记录该耗时，`workerMs` 从创建 Node Worker 开始至消息。合法性检查、执行和落子后序列化分别计时，`acceptedActionMs` 记录自准备开始直至动作被接受的耗时，并标注是否超出响应预算。同步验收不可强制中断，因此 10 秒只约束响应、不能硬保证动作在 10 秒内完成；这些均不是移动端或浏览器上屏时间。重放验证、持久化、终局计分、进程恢复及启动不属于单决策计时，但受监督器总墙钟限制。实际耗时未校准；400 次决策的理论上限约 67 分钟，不含这些额外开销，2 局只能筛错，不能决定最强策略。

可配置的 Minimax 2/3/4、Greedy 和 MCTS 均是现有 Worker 的路径；后两者并非纯算法：Worker 还可能应用终局 PASS、战术覆盖和搜索进度回退。不同请求预算及实际完成深度不得混称。两人三角常规界面菜单采用 Minimax；研究模型在 Worker 中另有 `neural-puct` 和 `model-free` 路由，模型清单包含 v2 试验兼容声明及训练尺寸限制，g11/v3 的效果和准入未核实，当前 arena 不支持它们，也不将其纳入产品档位。纯算法与独立对手池仍待另行实现和验证。

## 恢复接口与边界

入口 `node web/tools/run-ai-baseline-arena-20261117.mjs --run-root ABSOLUTE --config ABSOLUTE`；只有测试 fixture 能附加 `--fixture`。固定配置、源码静态 import 闭包哈希和重放一致性绑定 checkpoint；每动作和终结结果原子保存，重启时重放核验，单进程内复用正在进行的引擎。终结或动作的写入各计一个 `progress_units`。发现临时半写文件会保留并隔离；原始配置字节及源码哈希用于冻结身份，settings 字段按键和值核验而不要求顺序。检查失败或配置/源码漂移退出 78，重复运行锁冲突退出 76；PAUSE/STOP 或主动让出退出 75，完成退出 0。原始棋谱及 checkpoint 只留在 `working/tmp/high-level-ai-20261117/arena/` 下。

本域源码清单由入口导出 `sources()`，从 arena 和 AIWorker 的静态相对导入递归解析；闭包中 AIWorker 含有动态 import；其动态分支在本固定双人 66 点 classic 和三种策略下不执行：拓扑、研究及多人模型分支与最多 55 点的精确终局分支均不可达。对 Worker 或闭包文件的修改会触发漂移；若规则、策略或条件发生变化，应重新审计动态路径，不可沿用该清单。独立监督 job 的 identity_files 必须包含 `sources()` 全部文件（含 `web/package.json` 和 Node 可执行文件）、配置和监督入口。身份记录 Node 可执行文件 SHA、路径、版本、平台和架构；禁止非空 NODE_OPTIONS、NODE_PATH 和 Node 执行参数，不读取或记录其他环境变量。该范围不等于对全部机器环境的冻结。首次总截止时间及 host 故障恢复由监督器保障，独立审查未完成前不得启动 pilot。

`node web/tools/verify-ai-baseline-arena-20261117.mjs` 验证确定性 PASS fixture 的逐动作续跑、幂等、配置漂移、损坏拒绝及 fixture/配置限制；`node web/tools/verify-ai-baseline-supervisor-20261117.mjs` 使用真实 arena 与监督入口，在第一个动作保存后强杀 worker，确认监督器恢复、保留动作、完成两局并隔离半写文件。修复超时记录语义及更新 Windows 监督器后串行复测分别退出 0，耗时 8.040 秒和 9.212 秒；恢复演练有两次启动、一次异常退出，完成 6 个持久单元。原始收据在 `working/tmp/high-level-ai-20261117/arena/final-integration-v2-20261117/`，测试目录分别为 `lifeline-arena-fixture-RFutC2` 和 `arena-kill-8ojNVn`；按这两个目录检查未发现遗留进程。测试后确认监督器和 guardian 哈希与 Windows 回归使用的版本一致。先前版本的哈希和收据单独保留在 JSON 中。直接恢复回归还覆盖已有动作后缺失 checkpoint 时证据保留、监督进度存在时拒绝、失败状态矛盾、maxPlies 边界及计时字段；明显早于时限的超时记录被拒绝，允许 2ms 计时器截断容差。测试有外部 30 秒限制。这些演练不执行真实 Worker 策略、不证明真实对局性能或强度；正式两局前仍需独立审查、冻结完整 job/环境并完成代表性计时。配套结果见 [ARENA-BASELINES.json](ARENA-BASELINES.json)。
