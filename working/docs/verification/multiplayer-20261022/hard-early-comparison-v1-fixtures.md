# Hard early comparison V1：静态局面规格

2026-10-24。**PREPARATION_ONLY / NOT_ADMITTED / NOT_RUN**。
配套 JSON 是未来 checker 的输入与常量预期；没有游戏模块导入、引擎构造、计分调用、
行棋执行、轨迹重放、AI 请求、性能测试或包构建。它不是验证回执。
JSON 采用紧凑表示，共享默认状态、环几何、计分说明和来源身份；`Ref` 使用本文件内的
JSON pointer。自然前缀动作表的列在 `prefixActionTable` 明确定义，不能按猜测展开。

## 独立数字预期

四个人工计分局面使用 size9 六边形，217 个有效点；所有出生点保留。
BLACK 的全部环点、WHITE 的节点/线点、每条显式边和历史字面量均已列入 JSON。
它们可能违反自然落子的相邻节点/起点连通约束，因此明确不主张自然可达。

| case ID | BLACK 友方点 | 无敌空腔贡献 | 各玩家面积 B/W/P/G | BLACK 终局 margin |
| --- | ---: | ---: | --- | --- |
| v3-two-empty-singleton-pockets | 13 | 1+1 | 15/1/1/1 | 14/217 |
| v3-one-contaminated-one-clean-pocket | 13 | 0+1 | 14/2/1/1 | 12/217 |
| v3-larger-clean-seven-point-pocket | 13 | 7 | 20/1/1/1 | 19/217 |
| v3-mixed-seven-point-component-and-clean-pocket | 19 | 0+1 | 20/4/1/1 | 16/217 |

最后一个七点连通片含 WHITE 的两个节点及中间线点，另外四个空点一并排除。
另一个独立空腔照常计入。相同大环的纯空对照计入全部七点。
四例从人工提供的 live 状态（连续 PASS=3）调用一次 BLACK PASS 后，预期 BLACK 独赢、value=1。
这只是在提供状态上的原生终止契约，不能证明环形局面的自然前缀。

新 size7 的 p3–6 每个人数各两个自然前缀规格，共八例：

- BLACK 沿出生点边界射线走距离 2 的开局，其他玩家依次 PASS，再由 BLACK PASS 结束。
  面积为 BLACK=3、其余=1；三人 margin=2/28，四至六人 margin=2/127。
- 初始状态全员 PASS，最后一位玩家执行根 PASS；所有面积为 1，DRAW，value=1/p，margin=0。

JSON 列出每一步的行动方、跳过数、revision、turnCount、无 auto-skip 预期及各席位未执行的合法动作见证。
PASS 只增加 revision/连续跳过，不增加 turnCount 或历史哈希。三人用三角盘，其余用六边形。
这些是静态合法性论证，尚未执行原生验证，不复用历史 size5 回执。

另加入唯一 size9 三人自然空腔前缀，合计九个自然前缀规格：
BLACK(4,0)、WHITE PASS、PURPLE PASS、BLACK(0,4)、WHITE PASS、PURPLE PASS，
再以 BLACK PASS 为根动作终止。两次落子之间的 PASS 不会提前终止，因为第二次落子重置跳过数。
BLACK 的三个节点为 (0,0)、(4,0)、(0,4)，三条边为 `0,0|4,0`、`0,0|0,4`、`0,4|4,0`。
九个线点完整列入 JSON；边界共 12 个友方点，内部仅 (1,1)、(1,2)、(2,1) 三个无敌空点。
所以 B/W/P 面积为 15/1/1，value=1，margin=14/45。最终 revision=7、turnCount=2、history=3。
每一步后的未执行合法动作见证、三个完整历史哈希和两次落子后的物理态均明确列出。
这是 **STATIC_ORACLE_SPECIFIED_NOT_EXECUTED**，原生行棋、计分和终局验证尚未执行。

Superko 另有 size7 四人新开局的“注入禁止后继哈希”输入与仅移除该哈希的对照。
两条完整哈希字面量独立规定；注入历史也不主张自然可达。禁止输入要求落子失败并恢复物理状态。

## 八份旧物理快照

JSON 绑定 p3–6 各 turn96/128 的文件字节/hash、精确 JSON pointer、实际 V3 state 的
`SHA256(JSON.stringify(state))`、动作 hash 及原始 V2 `sourceStateSha256`，后二者没有混同。
它还绑定旧 replay 回执和冻结 V2 文件。仅进行 JSON 解析与摘要核对，没有重放。
八份实际 state 摘要均与已有 fullHard 请求输入记录相符。

旧快照由 `3351258b...` 引擎产生；当前规则源为 `3b70b69c...`。
恢复时必须保留完整物理状态、边、历史、跳过、认输、行动方和 revision，并将旧计分缓存视为缺失。
未为这些复杂旧状态编造新规则面积/赢家，也不继承旧验证、训练标签或棋力资格。
当前 bundle 已是 `bea2a7c9...` / 240388 字节；这里不重复验证其已有回执。

## 冻结前缺口与协议审查

以下两项仍为 **UNADMITTED**，阻止完整执行 suite 冻结：

1. h0 贪心反例尚无独立确定的输入、应对和赢家预期。
2. 切断/远端玩家威胁反例尚无独立确定的防守动作与所有相关应对的论证。

原先缺少的“新空腔自然终局”已由上述 size9 单空腔序列补齐静态规格，尚未执行。
设计没有要求自然形成多个空腔；多个空腔的独立数字预期仍由人工局面提供。
不能把静态规格称为原生验证通过，也不能据此声称多个空腔自然可达。

对 `hard-early-comparison-v1-protocol-draft.md` 的静态规则/来源审查：新规则绑定、旧快照边界、
PASS/Superko、人工与自然输入的区分均与源码一致。此前 mustfix 是明确列出自然空腔缺口；
现在已补充单一静态规格，root 同步协议状态，后续原生验证仍不能省略。本文件没有运行授权。

准备阶段仅完成 JSON 解析、14 个 case ID 唯一性、坐标范围、人工加法及八份旧摘要核对。
这些数据检查不是独立计分算法、自然前缀执行或性能/棋力验证。
