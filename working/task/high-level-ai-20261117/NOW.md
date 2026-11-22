# 当前执行入口（2026/11/22 18:19 现场）

用户已回复“追加最多10小时，直接执行（推荐）”，原目标继续执行：程序自对弈、GPU学习和搜索形成能与真人有效对战的AI。双人三角边长11先行、手机离线优先、每步最多10秒；最高棋力、稳定胜真人、iPhone及扩展模式均未完成。不要再把旧“等待新预算”当作当前条件。

实际工作树 C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game，codex/high-level-ai-20261117；原 C:/coding/py/line game 只读。保护旧C44ae页面、存档、旧包与服务；不push、不晋升、不发布。

## 第一代CUDA400已完成，开发12局对战中

master = working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000。
共同窗口为11月22日14:30至11月23日00:30（保守从最早收到答复的分钟向下取整），start1795329000000，deadline1795365000000；准备、实际probe、浏览器、恢复、自对弈、拟合和最终对战全部共用，不重置截止。

- compute-window.json SHA 787d0e259b1e43754798d3935b6b7c451642f0db311b00a226b0fa0734ba2a0b。
- owner-training-direction.json SHA 1b5ad45ca3719dd2e820d1c08a4eada94235c967dbd8ca03dde173b27ae72483。训练方法已授权，不再重复确认。
- 原任务 master/generalization-loop-v3 已 FATAL：job SHA 0d76d1c4d3d506fafeebe9b2a0c145ee7dfe16e85225fed8252d4b2d9b03a274，config SHA cdf1be628ef47f7ab19b09e746f0509098caeae92b3ca3e77909d16d6d2397e3。旧 PID 和旧 RUNNING 快照不是活任务证据，禁止重启终态。
- 本轮第一代 DATA 已24/24结果、589 units：18自然终局、6超时、0截断。540条新合格策略目标，replay已合并，101/101 prepared records已完成。超时不填终局z。
- 旧失败为Python V1不支持V8 decision新增transport，已另建V2严格消费者并通过真实101条/1403行只读验收及25类篡改拒绝。旧FATAL和22份原字节失败证据保留；修复提交22bbc388，没有修改旧源或已完成记录。
- 唯一真实模型任务现在为 master/generalization-loop-v4-recovery，g1已400/400 CUDA更新并有完整fit收据，候选8a20937fc2ef0a916e6d17e57af55eb5040aa8e4a5d2155baea8a0cc3c992567；策略和值各400更新、24组参数均变。训练799行/验证604行。supervisor21460、loop41704（只作定位，接续须核命令行和持久增长）；generation1/phase dev，18:18已2/12自然局，对父d0换座为1胜1负，仍有10局未完成，不作选代结论。
- V4 job SHA e25888183c0eb5e12c2411d4db3a9e89828c3ae2ef1dabce79817bfedafddeba，config SHA 9f991eaab00d6fb3f38678547b0293b3fc6a7b99a3a2bb0a0e45973d8dd5e95c，recovery receipt SHA a8b4c3b0ff79b0227028d59d4cd32ea562631728017a1829fe50b7750c00c465。root标准Node独立复核99项源码闭包PASS。101份prepared复制及原preparer revalidate为newRecords=0，identity/index原字节不变；从父权重step0开始，没有虚构旧optimizer。maxGenerations仍2，同一00:30截止。
- V2实际微型CPU/CUDA恢复6测试/66.458秒PASS，4故障点逐张量optimizer/RNG及candidate一致；V4的clean两代、g2 data中断、converter半写、decision后恢复、PAUSE/重复拒绝/显式恢复、损坏退出78已有分次合成证据。首个quick总体超时仍为PARTIAL_OR_FAILED；后续修正测试器的g1代数断言并单独补测，不能声称单次全通过。详见V4-CONTINUATION-RECOVERY。
- 新source pins 97项及冻结协议独立预审一致；V8 worker identity仍为dbe4e269…，与新supervisor的独立job identity分开。迁移receipt的旧状态字样是准备快照，不能代替现场progress/进程。
- 每代最多24数据赛程、至少8自然局且转换后至少128新合格policy目标，400次CUDA joint更新、12局换座开发门；最多两代。timeout/truncated不填终局z，非法/身份/来源错误不放宽。开发门要求全12自然，内部best不是产品晋升。

## 本轮已完成的真实结果

1. 真实回复覆盖probe四请求全部COMPLETE、零外部超时，约7.7秒/请求。OFF在两个已见局面均已访问真实后续反击（1访、18访），ON未显示明确优势；不支持“本轮基线完全漏访这两个反击”。不能据此还原旧败局原搜索树或声称棋力变化。原plan 04956c64…保留，结果见REPLY-COVERAGE-REAL-PROBE-20261122.md/json。
2. master/v3-browser-check已COMPLETE，PASS_SCOPED_REAL_CHROMIUM，20.235秒、两场景、errors0。真实黑/白AI各一手，绘制机会约7.61秒；人类座位由测试脚本扮演，非真人棋力、非手机。离线恢复、PASS、暂停、悔棋按原执行器通过；两份导出另经独立同原生引擎逐行动重放。见NATIVE-PV-V3-REAL-BROWSER-20261122.md/json。
3. b76的v3离线包de6e4757…来源绑定不变；原build状态保留，新的浏览器结果是追加验收证据，不覆盖旧receipt。手机和完整强度仍未验。
4. root在同一604行留出目标上实际CUDA前向对比父d0与g1：策略CE 1.985143499→1.859841512，价值MSE 0.962829149→0.951789590；新结果与fit收据一致，恒零value基线为1.0。学习有改善但价值误差仍大，不能替代新对手棋力结论。来源/命令见G1-SAME-HELDOUT。
5. 新g1隔离离线包28b960de34ce7b19d736d80c708254626b0fb629513dca273f49e564ca14ff8b已构建（139资源），master/v4-g1-browser-check现场COMPLETE、2场景；最终报告与导出独立重放正在核对。没有替换旧页面、发布或通过手机验收。

## 实际电源故障与恢复

原system/execution防待机PID13604 API=true仍未阻止Modern Standby：14:33:35 Idle Timeout，14:40:42 Austerity Battery Drain Budget Exceeded，15:03:01再次进入，15:43:15 Power Button退出。本轮三次长timeout分别约132秒、1325秒、2412秒。不能再用ACTIVE旧文件证明机器没睡；当前15:46电源在线、电量100%。root已提示训练时接电/勿主动休眠；临时display companion已于15:48:03实际启动PID42568，Display/System/Execution和线程Display保持API成功；其后短时无新506/507且持续进度，不能保证后续不睡。

旧单循环和全流程display均于17:44:31因CHILD_FATAL自动释放。修复专用短期display PID37844固定18:20释放。V4全流程display PID37524已18:06:03 ACTIVE，API成功、同00:30截止，后续终评绑定final-transfer-v3两批。新V4独立AtLogOn任务已登记并读回Ready，guard现场CheckOnly返回BLOCKED_SUPERVISOR_LIVE；不传resume、不清父子STOP/PAUSE、不复活旧FATAL。真实登录未演练；powercfg /requests因非管理员权限未读回。全局master/ALLOW-SLEEP释放防待机，循环STOP/PAUSE/截止按协议保存停止。

## 后续顺序

继续g1开发12→内部决策→仅第二代。终评四冻结前缀/四对手/双座共最多32局，分两批各16；新R4准备器、checked runner v3及protocol v3已接V4，独立G5配置/合成门禁及文件级原子幂等检查PASS，尚未准备真实终评。R2冻结开局原字节SHA被显式检查；bridge连接旧config→recovery→V4，并验证cycle/config身份与99项闭包。强制选最新完整fit（g2有效收据优先、损坏不回退g1），不按终评分数挑。源码/配置/协议已绑定的活任务不能热改。

原master native-pv-followup-10h-1795097873219及所有更早结果只读：其screen为b76三胜五负，原数据2自然+3超时+第6在途，没有fit；不能把旧RUNNING快照当当前worker。详细执行提示词见C-NEXT-ACTION-PROMPT-v7.md，新事实优先以本入口与真实运行证据为准。
