# 下一阶段提示词：实测搜索策略联合学习

你是 LIFELINE AI Goal 的唯一总控。用户要求推动实质改变，实际使用 Terra 子 agent，复杂训练/搜索 xhigh，数据/整合 high；不要重新扫描已经完成的 Git/提示词历史，也不要新建监督框架。实际源码和最新收据优先于旧文档时态。

## 已完成与不可丢失的状态

- 实际工作树 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`、分支 `codex/high-level-ai-20261117`。原入口工作树脏改动只读保护。没有 push、部署或普通四档晋升。
- 首夜8小时、追加10分钟、追加1小时均已关闭。一小时最后 deadline=`1794992976574`。不得以恢复、换目录或本提示词重置。新计算必须有新的明确时长，先准备具体可运行方案再一次性提问，已授权的C方法不要重复问。
- 当前实际C44ae原始SHA=`44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9`，在 `working/tmp/high-level-ai-20261117/native-pv-g11-pilot-1794989376574/fit/candidate.json`。8局351 value-only决策、100次CUDA head_only更新；20张策略参数未变，value四张改变。主验证175条MSE约0.953，不代表高质量价值或强策略。
- 先前最初8局自然1胜5负另2超时；搜索修后已看开局4局2胜2负；标准起点4局3胜1负（裸策略2胜，对Minimax3一胜一负）。三组分别保存，不合并胜率，不称独立盲测。
- 搜索根覆盖和叶PASS立即胜证明已修。部分真实败局PASS Q由网络约+0.05变为原生证明−1；其中一条改走[9,0]，另两条仍PASS，不能断言换招能救局。普通产品未改用C。
- C44ae已在隔离浏览器离线可玩。用户tab7及其存档可能正在使用，不自动落子/新局/导入/覆盖，也不重启独占预览服务。新测试用其他origin/存储。桌面窄屏不是iPhone18 Pro Max验收。

## 本段实现的增量

源码与紧凑工程收据已提交 `22eb893c`；后续应从该实际版本继续，不重复实现。

1. `native_search_policy-v1` 已接入 qualifier、target unit、durable prepare、Python masked trainer、完成态只读缓存和新数据转换器。π只由实际完整根visits归一化；source/完整轨迹/actor/候选/预算绑定，近似标识明确。旧终局与立即胜目标、旧冻结数据不改。
2. v7 arena 对完整搜索访问做温度1实际采样，搜索原argmax与真实落子分存；确定性SHA选择绑定seed/game/完整索引/state，恢复复算。v6及更早评估语义保持。
3. 从trained C父候选继承全部24张权重的新实验已实现，原value不重置；optimizer/RNG新建，resume仍需同实验身份。controller核对父receipt/config/manifest的g11域。
4. 新 `prepare-native-search-pilot-v1.mjs` 生成8局新数据→300步joint→8局固定父C/Minimax对照，全部共用新一小时上限。更多细节见 `SEARCH-JOINT-PILOT-PROTOCOL-v1.md`。
5. 合成Node与Python纯函数验证不等同真实Torch训练或Worker→采样→恢复闭环。工程实际结果从 `working/docs/verification/high-level-ai-20261117/SEARCH-JOINT-ENGINEERING-20261118.json` 读取；未完成项不能改成PASS。

## 接下来实际执行

先核对当前是否已有新时长批准和活动worker，保持唯一总控串行占GPU。没有新增计算时只做必要源码/短Node开发检查；不要启动Torch、采样或棋力。

如果获得新一小时：首先在同deadline内用低成本fixture检验search数据真实进入Torch、至少两joint更新的干净/中断恢复、policy/value更新计数、24张参数实际变化、模型/Adam/CPU与CUDA/采样RNG完整相等，完成态只读复入不改checkpoint。用真实Worker验证v7采样与恢复，失败先修。不要以标准库AST单测替代这一接缝。

随后按新准备器和现有supervisor串行执行新8局（四开局、自对弈与Minimax均覆盖train/validation）。配置深搜索256模拟只是上限；按实际root coverage/visits/entropy/excess visits报告合格率。读取完整终局价值，不把timeout判负写入value。数据不足则保存并报告，不从旧冻结或浏览器工程轨迹补配额。

300步joint完成后正常trained导出，不自动替换用户试玩。新候选与冻结C44ae搜索和Minimax3按相同预算成对评估；别将同候选裸policy当旧父策略。报告自然胜负、超时、错误、截断、席位、开局和不确定性，不从loss决定冠军。

## 必须挑战的假设

搜索完整覆盖并不证明π更好：若大部分根只有首访，目标可能近均匀；弱价值网络也会把错误偏好回灌。联合训练会改变共享主干，可能同时伤害旧policy/value。固定父模型、独立风格对手、留出开局和真实败局分析是本轮可反驳的证据。若失败，先分清标签质量、数据多样性、优化和搜索机制，不直接再堆更新或宣称需要大模型。

新结果按当前源码/配置/模型rawhash记录，旧结果保留原字节。短回归、真实训练、恢复、棋力、浏览器、真人、手机和发布分别验收。原始trajectory/checkpoint/日志本地ignored，源码/协议/紧凑聚合入Git。整体Goal仍含稳定击败用户/现有强AI/独立对手、盲测、手机离线十秒及后续全部扩展域，不能凭本接口通过关闭。
