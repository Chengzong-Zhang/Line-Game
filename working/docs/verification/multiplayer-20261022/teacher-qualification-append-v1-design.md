# 固定资格续局的独立追加方案（静态设计，未实现/未启动）

## 当前失败边界

原 `teacher-qualification-v3` 保持 256 continued ply、1800 秒绝对预算和全部
48 单位，继续完成原生审计。已经出现截断，所以原 `all48NaturalTerminals`
门不能通过。以下方案不改其配置、结果、审计、退出状态或预算，也不把追加
完成后产生的结果反写为原 v3 通过。

## 固定对象与来源

- 固定原 8 个状态 × teacher/medium/GNN 原首步 × medium/simple 应答，共 48
  个 unit ID；不能因胜负、PASS、截断或耗时更换成员或首步。
- 使用独立 `qualification-append-v1` driver、protocol、状态/检查点 schema、
  执行目录和绝对预算。继续共享不变的 v3 教师来源、冻结规则 runtime 与
  线性应答策略。该追加改变了观察续局的上限，不改变教师和应答决策算法。
- preparation 先要求原 48 个 result 与 48 个 native audit 全部持久化并通过
  完整性检查；新协议逐单位绑定父 protocol identity、父 result SHA256、父
  native-audit SHA256、父 finalState/actions digest、原 first-choice digest。
  父 verification 必须明确保留失败状态，不要求父资格 gate 为 PASS。

## 复用与追加

1. 已自然终局的单位不重放已完成的策略决策，不重复终局计分；作为 immutable
   inherited-result 引用保留原 result/audit bytes。新汇总显式记录 inherited
   数量及来源，并核对该结果就是父审计所覆盖的结果。
2. 只有截断且 `outcome=null` 的单位才运行。起点必须是已通过父原生审计的
   finalState，保留完整 Superko history、当前玩家、边、跳过和认输字段。
   原 source actor 继续使用 medium，其他席位使用原 response；不再执行首步。
3. 新 checkpoint 只记录追加 action 后缀、完整末态、parent digest、计数和
   追加单元身份。恢复逐动作重放后缀并与末态核对，不重新求原动作或后缀中
   已持久化动作的策略。已完成新结果及审计仍不可变。
4. 原生审计复用已验证父前缀，从父 finalState 用原生引擎逐步重放追加后缀，
   核对 before/after hash、actor、合法性、历史和自然终局精确面积。该审计
   显式分为 inherited-prefix proof 和 newly-replayed suffix proof，不能声称
   本次重新独立计算了整个原前缀。
5. 最终新 gate 仍要求相同 48 单位全部自然终局且 audit 完成、两种 response
   下 teacher 的平均配对终局份额都严格高于 medium 和 GNN。任何新截断仍
   `outcome=null`，不能用非终局面积或启发值补分。

## 建议预算与成本估算方式（尚未冻结）

建议一次性上限为每个原截断单位最多追加 512 ply，即总 continued ply 上限
768；新全局绝对上限建议 3600 秒、单 worker 60 秒分段。最终决定应在原 48
单位和审计全部完成后，用实际截断数和当前测量冻结，不在追加运行中递增。

暂按原运行中约 10–14 个持久策略动作/秒作规划：若有 24/32/38 个截断单位，
最多追加动作分别为 12288/16384/19456；对应策略动作成本约 14.6–20.5 /
19.5–27.3 / 23.2–32.4 分钟。还要加 checkpoint/I/O、后缀原生重放及精确终局
计分的成本。面积计分可能存在长尾，因此 3600 秒是停止上限，不是完成保证。
此估算仅依据完成性与动作吞吐，不使用胜率或分数选择上限。

## 启动前恢复验证

新 driver 必须另做有界小图 fixture：包含继承终局与追加截断两类；在后缀
action/result/audit 持久化后各故障一次，比较恢复与干净执行的同一后缀和
最终结果；确认 inherited bytes 完全未改、父前缀策略调用数为 0、已完成
单位不重跑。另测父 result/audit/schema/hash 漂移、后缀非法历史/actor、
重复启动、PAUSE/STOP、监督者退出、残缺写入、原追加绝对预算不能返还。

新的绝对预算只属于新协议。旧 v3 的 1800 秒预算和失败收据保持原样。
模型装配入口必须显式支持并验证追加 provenance，不能把新 wrapper 当作
原 v3 qualification receipt。所有这些目前仅是静态方案，尚未执行追加。
