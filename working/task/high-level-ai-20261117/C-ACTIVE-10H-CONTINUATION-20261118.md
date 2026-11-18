# 当前十小时执行接力：不要重复启动或重置预算

用户已明确追加最多10小时直接执行，旧8小时/10分钟/1小时均结束。当前唯一新窗口：start `1794998400277`，deadline `1795034400277`，北京时间2026-11-18 18:40:00.277至11-19 04:40:00.277。恢复、换阶段、换目录均不重置。

实际工作树：`C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`，分支codex/high-level-ai-20261117。原入口脏工作树保持只读。源码/工程收据：22eb893c、9d636341、43231cfb。交付用户tab7/试玩C44ae及存档保持不动，无push/发布/晋升。

## 已实际通过，不重做

- 搜索目标、durable prepare、Python trainer、trained父C全部24张权重迁移、v7温度1可复原采样已实现。目标只由实际完整根visits生成，截断policy-only，旧冻结目标不重标。
- CPU和CUDA各两步真实joint工程测试已exit0：policy/value实际改变；干净/中断恢复的模型、Adam、适用CPU/CUDA/采样RNG与计数逐项相等，candidate JSON字节相等。checkpoint容器hash可以不同。COMPLETE只读重入通过。这是g5合成标签工程，非产品候选。
- 正常g11真实v7首行动持久化后强杀→恢复，最终LF源码测试23.369秒exit0，2个截断短对局、8行动均采样、5次非argmax；完整原生重放和采样复算通过。原始结果在 `working/tmp/native-search-arena-recovery-fqDS33`，旧CRLF版本一次通过记录另保留。
- runner误移动supervisor临时文件的并发风险已修，仅隔离自身checkpoint/progress/summary数字PID临时文件；合成回归通过。新prepare最大窗口10小时，原一小时仍合法。
- 细节与实际命令见SEARCH-JOINT-LIVE-ENGINEERING-20261118.json；协议为SEARCH-JOINT-PILOT-PROTOCOL-v2-10H.md。

## 当前实际任务

总根：`C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277`。

首批pilot：`C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277/pilot-1`。

data已由独立supervisor启动：`supervisor_pid=37600`，曾核对实际进程命令行归属。启动只是历史线索，继续先读现场state/progress并核对PID身份，不能凭本文件重启。首次核查RUNNING、1/8完成、6持久单元、一次attempt/零异常；worker当时38212，guardian36300。

配置SHA `9ddf74cbdc85207d73fe563f3baf593f6dfb28daadf78b5b897dcdb23c980195`，jobSHA `d24be1f90fa63fd4dce9e984c48165e1a119d176152311b1ed38c2bb405e3c9c`。固定deadline1795034400277。

当前data配置：4个四手开局，每split均含自对弈与Minimax3，8局交换座位；父C44ae，256模拟上限/256节点/深度16/2500ms内部搜索/5000ms外限/proof75。逐行动checkpoint和监督重试生效。状态读取data/progress.json、supervisor-state.json、checkpoint.json；PAUSE/STOP作用于该stage根。

## 后续依赖顺序

1. 保持root串行占GPU/重计算，核对持久增长；状态/进程暂时读不到不能直接当终止或再拉worker。等待data完整checkpoint，逐status报告自然/截断/超时/错误，不丢分母。
2. 用独立converter `native-search-dataset-from-arena-v1.mjs --config <data/config.json> --checkpoint <data/checkpoint.json> --split-map <data/split-map.json> --output-root <pilot/dataset>`。summary源声明需与本次实际runner一致；不要改源或旧hash通过检查。
3. 生成fit：`prepare-native-search-pilot-v1.mjs --stage fit --pilot-root <上述pilot> --start-epoch-ms 1794998400277 --deadline-epoch-ms 1795034400277 --dataset-root <pilot/dataset> --python C:/Users/zcz/anaconda3/envs/rl310/python.exe`。读取返回start_command，通过已有supervisor启动；固定父44ae所有权重迁移、joint300/batch32/lr0.0001/policy1/value1。train/validation各须有非空自然终局搜索记录。
4. fit COMPLETE后生成eval：同prepare `--stage eval`、同pilot/start/deadline、`--c-candidate <pilot/fit/candidate.json>`。8局开发对照：新C对固定父C搜索、Minimax3；原生起点与独立保留开局各交换座位。新旧C同64模拟/64节点/深度12/2500ms/外限5000ms。不是盲测，结果不能合并成AlphaGo等级。
5. 汇总π质量/有效mask/策略漂移/验证loss及完整自然胜负/失败，原生重放。依据真实结果和剩余授权时间决定下一批规模并冻结配置，不能盲目堆更新或为占满十小时训练。到deadline保存停止；已有候选保持隔离。

## 重要路径

当前C父：`working/tmp/high-level-ai-20261117/native-pv-g11-pilot-1794989376574/fit/candidate.json`，SHA44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9。

g5工程父：`working/tmp/native-pv-test-only-xdldk24x/cpu-head_only/run/candidate.json`，SHAd62ba6167b3dba698dd9c1bd25cb09090b1a515b0edd5150716e13979b924a4d。工程fixture源：`working/tmp/native-search-data-fixture-MIQGBu`，CPU ycbzr1sw、CUDA94ua0siu两个joint fixture保留本地。不要拿它们做g11训练或棋力。

整体Goal仍含用户真人、独立盲测、手机离线完整十秒和全部扩展盘型/人数/多起点/拓扑，未完成，不关闭。

## 后续现场更新：data与joint fit已完成，eval进行中

- data监督COMPLETE：8自然终局、225行动、233单元，一次attempt、无异常。converter输出176近似搜索目标，train54/validation122，manifest SHA d43b26bfd71d35a69c219f96a02a410c3af2a1a1a14c2c962cd51650324f984d。176 eligible+4非visit+45非native=225。visits14800/roots3257、首访外11543；visits/roots最小1.943、中位4.399、平均目标熵1.647 nats。全部8自然终局，无超时/非法。
- 原fit在progress225时Python原子替换progress遇WinError5，checkpoint实际已完整226；supervisor FATAL。原目录与tmp/日志保留。没有修改冻结源码或改检查点identity。
- 完整复制13份prepared/checkpoint/progress文件到fit-resume-1，逐SHA相等，新监督job显式--resume；保持模型/Adam/RNG和同training identity e0fee19297dc0245841cc2f1489ab47a82173ac5fd1512e42c86aa1218648b44。从226续到274，再次同I/O错误（progress273）。保留该FATAL。
- 再完整复制到fit-resume-2，逐SHA相等，从274续到300并监督COMPLETE；不是三次300，也没有退回progress的225/273步。所有旧失败与两份recovery-copy.json/本地operator源码保留。Windows句柄冲突来源未证实，第二次错误不能归因于root轮询；后续应做I/O短有界重试及专用77状态传播，teacher_reply_coverage正在另存patch，**尚未改冻结trainer/controller**。
- 实际新候选：`pilot-1/fit-resume-2/candidate.json`，SHA **27db6a6e2d32f3efda4d6e2c2b9112717871813f1f1050de8525af86e7cce8a6**，joint300，policy/value各300有效更新，search抽样9600。全部20张policy/shared与4张value张量有实际F32变化；policy48514标量中31685变，value4225中2376变。anchor logit最大漂移10.7097；新122验证policyCE2.39264/valueMSE0.79224，不能直接和旧不同数据MSE0.953作进步比较。
- 新C仍FIT_PENDING_STRENGTH_VERIFICATION、未准入；用户旧试玩C44ae未改变。独立只读复核报告SEARCH-JOINT-PILOT1-DATA-FIT-REVIEW-20261118.md/json已由Terra写入、尚未提交时应核git status保护它们。
- eval已经生成并启动：`pilot-1/eval`，configSHA f77992835037677cc38c5de5f1dec2dc40c8ce6534c6defed3d2a362411bd4eb，jobSHA410592c60f924e954ec4d9d7052f1654172a6ec545624108ba659f0c5845dc13。supervisor当时7348、worker33300；继续核现场身份/状态，不凭PID重启。最近观察1/8完成、第一局新C黑14:5胜旧C白，第二局进行中；不能据一局称增强。
- 继续以Node fs短时读取progress/supervisor-state，尽量避免任何不含DELETE共享的长读句柄。新eval COMPLETE后做原生重放/独立聚合，再定下一批。offline_budget_adversary正在只读写24局新数据/32局多对手扩大草案，不是已执行计划；不要改变正在运行的source。
