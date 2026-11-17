# 在途控制与产品 pilot：独立静态审查

审查仅阅读源码、现有冻结对局和哈希；没有启动教师搜索、训练、CPU/GPU 模型测试或浏览器。所审字节：

| 文件 | SHA-256 |
|---|---|
| `web/tools/verify-defensive-campaign-inflight-20261118.mjs` | `8a96c16aaf54d3cf29426351bf1f5716b47eeca44c782abd0bf3d1adde173692` |
| `web/tools/prepare-product-teacher-pilot-20261118.mjs` | `98c276b71a0562f387f19c15fde00cd8f8aef12485b55775ecbd62cce74f59e9` |
| `web/tools/verify-product-teacher-pilot-20261118.mjs` | `3fe01db2e7bcafde016898a34dc99a7f33406a59282a2a544b26b3c263c4d5ab` |

## 在途控制测试设计

原设计中 deadline 设 20 秒但默认等待仅 8 秒，可能在截止前先判超时；已反馈并改为按实际剩余截止时间加终止宽限等待，仍受 suite 总上限约束。当前代码在 STOP、PAUSE 和真实 deadline 之前检查 campaign 处于指定 g11 shard、无 sample/未完成结果、producer 端口租约开放，并通过同一个 PID 的创建时间、命令行和两次 CPU 时间增长支撑进程正在工作；这不是 JavaScript 函数栈采样，不能宣称直接观测到了 Minimax 栈。

控制后代码检查 supervisor 状态、launch 与 exit receipt 的 PID 和 identity、相关进程退出，核对相同 shard 的 active index、进度及输入 hash，且样本、无标签结果和单元 receipt 尚未提交。PAUSE 案例先提交一个独立小盘测试样本，再中断 g11 shard；恢复前后比较已提交 sample、receipt、producer 文件 hash 和 sample 修改时间，并要求恢复后新的进程实例及 active attempt 递增。deadline 案例要求真正到达固定绝对时间，过期后 resume 不能延长截止或启动新 worker。旧产品校准输入、已完成 sample 和 checkpoint 在前后只读对照。

此前的启动前 marker fixture 与这里的在途测试范围不同。以上是源码和断言设计，不是测试通过的证据；实际停止延迟、PID 退出、重启与证据保护应以最终执行回执为准，进程 CPU 增长也不证明函数栈位置或所有故障下的行为。

## 八状态产品数据 pilot

8 个候选来自既有产品规则开发对局中的 **8 盘**，固定 4 train、4 validation；换座配对位于同一 split。只读地从 checkpoint 内原始 Worker request 提取 8 份完整 serializedState，独立计算 JSON 状态 SHA，均等于提取器常量、相邻行动的 before/after，当前 actor 均一致；8 份均标为非终局、g11 双人 territory-v3 与 `duel-first-unprotected-v1`。这一字节检查未运行棋局。提取源码进一步要求原生重放两步 opening，再恢复包含 root、边、history 和 actor 的 opening state，逐步检查 actor、合法动作及前后状态 hash；真实重放测试结果仍需实际执行回执。

固定方案依赖早先看过的开发局，不是盲测或独立泛化评估；不同游戏也不足以保证样本分布独立。对象键顺序归一用于去重，数组顺序保留，不保证识别所有规则等价的集合型数组重排。

`--prepare` 只构造输入和本地来源证据，不建立截止或执行教师；`--freeze` 才按当时墙钟创建 900 秒的绝对数据截止及监督 job，重新检查来源与准备证据。目标为 4 train、4 validation，候选各 4 条；任一预算不足、未知、耗尽或中断都可能使目标不达成，不能把 8 个输入当作 8 个标签或完整数据集。应报告已尝试、合格、失败/未知、未处理及各 split 分母；B 准备与拟合不包含在这 15 分钟内，也不会自动延长数据截止。

预先计算的 supervisor identity 会在启动后与 supervisor-state 比较；现有 supervisor 本身在启动时根据当时文件重新计算身份，**不自动以该预期值作启动门槛**。因此仍需紧接启动对照实际 identity；不一致时及时停止并保留证据。已验证的身份不是对未来文件的锁，source drift 检查亦有轮询窗口。独立以静态扫描遍历当前字面 import 得到 21 个 JS 模块、两个字面动态 import，无缺失或非字面导入；AIWorker.js 与 ExactEndgame.js 不在当前 campaign/teacher 字面调用闭包。该范围不代表完整运行时、驱动或操作系统环境的冻结。

prepare/freeze 使用独占创建，避免覆盖现有运行；中断留下的不完整准备或冻结文件不是完成结果，不可静默改写，应保留并另建运行目录。实际 plan/job 和 8 条提取产物尚未在本审查中生成或执行；结果不得提前标为数据采样完成、训练完成或棋力验证通过。
