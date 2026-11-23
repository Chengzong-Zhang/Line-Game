# 当前状态（2026-11-23：本轮已结束，总 Goal 未完成）

**本轮棋力结果不达标，没有训练出用户要求的强 AI。** 两代程序自对弈/GPU训练真实完成，但候选尚未稳定胜过父模型、M3或真人；不能把工程进展当成棋力达标。

实际工作树 C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game；分支 codex/high-level-ai-20261117。原 C:/coding/py/line game 只读。没有push、发布或产品晋升。Goal保持active，不标complete。

## 已完成的真实结果

- G1/G2各400次CUDA参数更新，合计800；G1未被选上，所以G2仍从父d0权重开始，使用扩充replay。新数据48局结果，其中42自然终局、6超时；G2为24/24自然。
- G2候选 bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a；父 d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15。开发赛的internal-best标记只保留为历史选择，不是准入证据。
- 冻结32局全部自然：20胜12负；44ae 4–4、M3 3–5、M4 6–2、GAIL 7–1；1029手规则重放通过，0超时/错误/截断。见FINAL-TRANSFER-v3-INDEPENDENT-20261122。
- 父模型独立补充8局全部自然：3胜5负，黑1–3、白2–2；283手重放通过，0超时/错误/截断。A/B均正常退出。见PARENT-D0-SUPPLEMENT-INDEPENDENT-20261122。不能声称新模型稳定更强，8局也不证明一般意义更弱。
- 用户报告先后手均赢AI，仍被连续切断、不会构造连接长墙，感觉有一定提升。没有逐局导出绑定模型身份，保留真实反馈、不强行绑定bfc；真人验收未过。

## 具体诊断及隔离改动

- 当前终局学习gamma=1、PUCT回传不逐步折现；不能靠调折现参数解释短视。两个真实反击OFF/ON共4请求证明原搜索也访问过实际反击，不能简单归因为完全未看到。
- 同966留出行父→G2价值MSE 0.985760→0.978299，但距终局最近72行0.993113→1.024785，训练均值常数基线0.967351；对应144训练行也未拟合好。价值梯度非零、无输出饱和；单批梯度不能证明唯一原因。只读CUDA诊断53.656秒，没有optimizer更新。见G2-VALUE-HORIZON-DIAGNOSTIC-20261122。
- native-root-structure-analysis-v1和native-cut-response-probe-v1已实现、通过纯规则及交叉审查：区分共用切点失2节点与冗余断2边不失节点。G11某败局31个下一回复均无直接节点损失，表明一手防切不是通用解。未接入当前训练/产品。
- native-anytime-minimax-v1已隔离实现从浅到深、深层超时保最近完整层。两个已知G11状态同1000ms预算均保留深2；旧直接深4没有返回动作。仍沿用最多20落点+PASS及子树cap，不是完整合法根教师标签、没有完整棋力结论。完整clone已修复并验证custom roots/positions、历史、actor和异常时钟。见ANYTIME-MINIMAX-KNOWN-STATES-20261122。
- G2 854个合格native动作全程温度1；单访问根平均质量仅1.93%，不支持“大量低访问弱根采样”解释。未来温度日程须对照，不能删输方或伪造z。见NATIVE-EXPLORATION-G2-20261122。
- 造数worker约3.958h、开发与原终评约2.792h，两个CUDA拟合进程合计15.26min（含IO/验证，非GPU busy）。下一版先真实协议预检、同预算整步提速，再校准并行自对弈。见COMPUTE-AND-MAINTENANCE-NEXT-20261122。

## 时间和恢复边界

本轮固定北京时间11月22日14:30至11月23日00:30；start1795329000000，deadline1795365000000。**窗口已过，没有新的训练/搜索计算授权；恢复Goal不延长窗口，也不允许第三代。** 主机时区曾改为Eastern Standard Time，所有预算依UTC epoch，不按主机本地小时判断。

所有模型/对战/有界搜索计算在北京时间23:47:47前结束，master/ALLOW-SLEEP已写。次日现场确认没有本轮supervisor或临时电源helper进程；V4/parent显示保持已正常释放，旧system-only保持也已停止。工具会话其后重启，不能把观察中断当成worker故障，更不能重启COMPLETE。

master=working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000。训练generalization-loop-v4-recovery、final-transfer-v3-20261122 A/B、parent-d0-supplement-20261122 A/B均COMPLETE，不复活。window SHA787d0e259b1e43754798d3935b6b7c451642f0db311b00a226b0fa0734ba2a0b；final plan SHAadc83cebb455c1f3b27c228544d3c40ecf477357ad8031b3f9d218583b079982；parent binding SHA1a8c0a7bd42a8c18efaadd4cc79e36e97ecc9cbc2f724b0e1d55068e8b54f9ac。

## 交付和下一优先级

2026-11-23 后续只做了无模型准备，没有新增棋力结果：固定训练/验证各32条真实自然终局搜索样本，跨23/18个game；五臂对照分别检查学习率、共享表示、策略目标和价值权重。隔离 runner、准备器与选择计划已保存，标准库 runner 8项、cohort 8项、自检和未授权来源预检通过。Terra 已分别实施准备器和独立审查；独立审查时runner为7项，随后主控新增收据绑定测试并重跑8项。新试验尚无前向/更新/对局，真实CPU/CUDA数值恢复和进程监督中断重启均未完成；准备器不生成正式job。详见VALUE-LEARNABILITY-STUDY-v1-20261123.md及VALUE-STUDY-PREPARATION-20261123报告。旧r1保留，当前无授权r2 config SHA b41f5ff7f718ea04228d59fa6caa814b966e15e6b1ca586fbff6bd8f4b4e830a。

2026-11-23 再接续：Terra已实现真实process proof（子进程实际故障/恢复、父worker退出19后监督器自动重启的源码）并独立审查，修复故障名覆盖父marker变量的确定性bug；正常study只接受新process收据，旧同进程收据不再准入。准备器只有真实proof通过才可生成READY_NOT_STARTED job，并绑定相同Python；当前仍UNARMED。runner标准库9/9、process-proof标准库自检、准备器自检通过，数值/实际进程演练均NOT_RUN。新r3保留于local，config SHA aaebfc407adefef644f46e344a8919a0fd5b8e74fe769bfcf0657553a3665d0a；r1/r2未改。只读输入审计独立复算：全训练1362行/1295输入、17冲突组，误差下界0.039794；验证966/942、8冲突组，下界0.026570；跨split精确价值输入0，同输入组legal差异0。未找到解释约1误差的确定性训练bug，不能把重复标签当主要根因。新执行提示词 C-NEXT-EXECUTION-PROMPT-v9-20261123.md 保留同一时段内恢复→五臂→按结果完整训练→新开局换座对战，不逐方法重问。新增计算尚待一次明确时长；目前不启动训练。

当前本机匿名入口 http://127.0.0.1:8918/ ，早晨仍127.0.0.1监听。两slot新Chrome真实单步/离线ready检查通过，但不是完整真人盲测；私密映射不读不揭示。旧8917链接不作为可玩入口，旧服务未关闭。手机真机和全局10秒尚未验收。

接续详读C-NEXT-EXECUTION-PROMPT-v8-20261122.md。优先小集合价值可拟合性、仅价值头/联合训练权衡、近终局与抗切断结构学习；再用新独立开局/强对手/真人验收，而非只追求更新数或改长墙奖励。新计算需要新的明确时段，方法和偏好不重新问；截止后可继续必要源码整理和有界无模型工程验证。

全目标保留：双人三角11→双人菱形/六边形→多人三角/菱形/六边形→随机多起点→双人拓扑→随机多起点拓扑，手机离线优先、电脑更强档、完整响应不超10秒。Git/PR完整可取历史与架构维护欠项继续保留。原模型/轨迹/日志/系统XML/私密mapping留local，仅源码、配置、紧凑证据入Git。
