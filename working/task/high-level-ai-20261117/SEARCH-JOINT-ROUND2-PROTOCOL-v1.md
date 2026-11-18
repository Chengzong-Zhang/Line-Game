# 第二轮：标准起点、全行动方价值与训练方式对照

预算沿用户明确追加的十小时：start `1794998400277`，deadline `1795034400277`（北京时间11月19日04:40:00.277）。所有准备、工程验证、数据、训练及评估共用此截止，阶段恢复不重新计时；没有发布或普通档位晋升。

## 根据第一轮结果改变方案

27db候选完成300次joint更新，策略和值参数确实改变；同122条验证输入上，CE从父模型2.770降至2.393，value MSE从0.968降至0.792，但访问众数命中从113/122降至63/122。实际8局对旧44ae为2胜2负、对Minimax3为0胜4负。增加双方思考时间的两局仍0胜2负，不能将更多搜索或更低loss等同更强AI。

这否决直接把27db作为唯一冠军扩大自对弈。第二轮保留44ae与27db两种行为，重点检验三项真实缺口：初始policy没有自主开局数据；强对手的获胜actor状态未进入value；小数据joint可能损伤旧policy。先扩大正确覆盖，再在同一数据上比较head_only与joint。

## 数据：30局、13种设置

先执行6局完整标准起点：44ae与27db互换座位、44ae与Minimax3互换座位、27db与GAIL互换座位，全部归train。此前固定四手之后才开始策略学习，这六局从genesis提供初始自主决策。

再执行12种四手前缀各交换座位，共24局。使用6个首手分组，每组两个不同后续前缀；前4组8前缀归train，后2组4前缀归validation。另4个首手分组保留评估。所有完整前缀状态不同，同首手不能跨split；六个首手组不能被称作十二个独立首手。所列“未用首手”指排除明确已用的设置首手，不声称它从未出现在任何历史或自主开局中。

固定前缀中，train的self/Minimax/GAIL分别3/3/2个opening，validation分别1/1/2；加canonical后，每种对手类别各10局。对同一个对手的配对对局固定同一C候选并互换黑白；self为两个C互换。

冻结数据预算：C外限10000ms、搜索2500ms、256模拟/512节点上限、深度16、cPuct1.4/priorMix0.05/proof75；Minimax3与GAIL内部预算7500ms、共用10000ms外限。C不因更长搜索未获胜而盲目扩大预算，优先增加真实状态覆盖。记录实际访问、根覆盖、fallback、结果和响应，不把请求深度当完成深度。采样沿v7温度1，seed20261120，独立game/decision/state绑定。

## 目标与去重

- 合格C搜索记录：完整合法根含PASS且每根实际访问，π=真实visits归一化；自然终局时带实际actor回报，截断只保留policy。
- 自然终局的其余自主决策：补`native_terminal_value`，覆盖Minimax/GAIL获胜actor、以及C未生成合格搜索的动作。不将对手行为动作当policy。
- 使用明确的`terminal_decision_indices`，只补未被search记录覆盖的动作；每个physical game decision的value恰好一次，不将C的value加倍。完整轨迹仍从genesis重放，原始字节与sidecar不改。
- 固定setup动作之前的状态不作这一批补充value；从`opening.steps.length`起纳入自主决策。空开局从0起纳入。`include_setup_values=false`写入lineage。旧全量terminal入口默认不变。
- 保留完整state/actor/history及split检查。相同自主完整状态不得跨split，实际共享genesis单列；不因来自不同opening而绕过。若真实碰撞，保留证据并显式修订派生协议，不能放宽哈希检查继续。

混合转换器为`native-mixed-dataset-from-arena-v2.mjs`，先保存原search派生数据，再生成新的mixed manifest；按类型重新资格验证，原标签不重标。报告每actor/类型数量、访问质量、共享初始与同split重复，不能将相关样本当独立对局。终局回报来自混合行为策略，不声称最优值或当前纯policy的真实胜率。

## 拟合与评估

两候选同从44ae全部权重初始化、另建optimizer/RNG；同seed20261120、batch32、lr0.0001、300次更新、valueWeight1。head_only冻结20张policy/shared参数、policyWeight0；joint允许全体参数更新、policyWeight1。若含policy-only截断行，两mode的可采样行集可能不同，同seed不保证完全同批次，应报告实际mask/类型计数。

先分别在标准起点对旧C、Minimax3、Minimax4、GAIL交换座位，各8局，作为已观察起点的开发比较；据完整结果选择后，再固定一个候选进行4种保留四手前缀×2座位×4对手的32局。参考8局与新前缀32局分开，不称真人盲测。原生完整起点仍是产品目标，不能只在强制前缀之后验收。

评估C与旧C采用相同search预算；具体预算/候选在评估spec另行冻结，不能按每局结果变更。Minimax3/4明确请求深度与内部时间，GAIL使用已有gail-all-sizes manifest/权重并绑定sha。实际完成深度无法从记录证明时就标未知。

沿用现有增量checkpoint、独立supervisor、唯一worker与STOP/PAUSE；新的Windows原子写短退避与专用77传播已通过真实文件占用的进程级自动恢复，CPU完整模型/Adam/RNG/计数与干净运行相等。新terminal子集与mixed目标已通过原生合成prepare和两mode真实Torch短拟合，工程不等于棋力。

到截止保存停止，报告各阶段完成数量与缺口，不降低根覆盖或伪造终局凑数量。普通四档、用户原C44ae试玩/tab7与存档保持不动。真人、iPhone实机、独立盲测及后续形状/多人/多起点/拓扑仍在总Goal中。
