# Hard 早期比较候选：静态设计 V1

2026-10-24。状态：**STATIC_DESIGN_ONLY / NOT_IMPLEMENTED / NOT_RUN**。这是待独立冻结的单一算法提议，不是执行协议、实现准入、性能或棋力成果。产品和旧证据均不修改；不恢复任何已关闭实验。

## 当前依据

已关闭的 `opponent-edge-json-hard-v1-r1` 在旧 GameEngine `3351258b` 上完成32请求，比较18→18、零比较12/16→12/16，无收益。4–6人24次请求全部完成fallback，但首个12步根评估只做2–5个模拟动作，没有完成anchor。该证据定位到首根续弈未完成，不能定位到某个耗时函数；也不证明新规则的速度。

「核对小程序领土计算」回合 `01a16987-b5b6-7900-b21e-e15e3044b6ca` 已完成、会话idle。本轮只读到其规则/指南核验通过的工具记录和结论，未重跑。live GameEngine仍为 `3b70b69c4c480117a4952b06c279054ec535268b4293b04b4d63f960ac4b0fca`。旧V3已经计开链和出生点；新变化是以全部友方点为墙，逐个计入不连外界且无敌方元素的空腔。落子、Superko、跳过和终止条件代码未改，最终分数及赢家可能改变。

现有 `verify-territory-v3.mjs` 中六点环直接helper检查覆盖空心7/敌点6；它没有多个空腔和混合连通片的独立面积oracle。闭合局面预期调用同一helper，支持分派一致性，不是独立算法证明。规则会话的完成结论不自动覆盖新的Hard自然终局、即时胜利排序、耗时或棋力。

当前Hard bundle仍 `b9a05c8d…`，内含旧 `3351258b`，不能因都叫 `territory-v3` 就视为相同语义。后续隔离对照须双方都绑定同一新规则源码，称“当前源码参考版本”，不能称已部署包的原样验证。实际接入前还需独立解决包/源码同步及验证；本轮不调用builder。

## 唯一候选

隔离候选按 **`[0,12,24]`** 加深，同时将活动层与已发布结果分开。`h=0` 只执行根动作及原生自动跳过，然后调用现有leaf；它执行零次策略响应，不是完整多人一轮，也没有检验对手应对。它改变算法和时间分配，不是等价加速或保证棋力不降。

保留650ms共同绝对截止、全部根动作与PASS、原fallback/响应策略/非终局评分、`.02`阈值和完整自然终局计分。完整扫完h0才进入12，完整扫完12才进入24。没有候选截断、子集挑选、外部预热、额外PASS探测或预算延长。不合入已失败的边JSON缓存候选。

最小实现范围预期为隔离的Runtime和Rollout：Runtime导出options与实际`new Candidate`两处都需改horizons；Rollout构造器已支持0，无需新增评分函数。其他当前源码依赖保持同侧身份一致。具体实现尚不存在，源码差异必须再独立审查。

## 比较与发布契约

每层/response-prefix固定入口anchor。anchor和challenger只有在相同horizon、相同完整response-prefix与评分规则下均成功完成leaf及所有post-check后，才计一次比较；`.02`只比较本层分数。不同horizon或不同策略数量的分数不混排。

独立保存活动层的evaluated/ranked与最后发布packet。packet明确携带horizon、response-prefix、评估根列表、完整比较数、发布原因和选中动作；返回TopN只取一个packet，不能用旧层分数填补新层TopN。

| 已完成工作 | 发布行为 | 比较计数 |
| --- | --- | ---: |
| 普通anchor，尚无challenger | 保留旧packet；没有旧packet则保留fallback | 0 |
| anchor及至少一个完整challenger | 原子发布当前层已完成排序，不要求首选改变 | evaluatedRoots−1 |
| 下一根或leaf/post-check触发DEADLINE中断 | 丢弃该根，保留最后完整packet | 不增加 |
| 全部合法根只有一个 | 完整评估后可发布；不声称比较收益 | 0 |
| anchor完成当前输入的原生唯一立即胜利proof | 可按下述例外发布proof packet | 0 |

只有DEADLINE中断可以保留packet返回；非法动作、非预期异常、评分损坏或身份不一致必须报错拒绝，不能吞错降为fallback或旧packet。

这修正了当前源码“新层anchor完成立即覆写published”的行为：深层单anchor不能抹掉浅层已有比较。活动层可以更深，实际发布层仍较浅。还须同步处理首层`published[0]`可能为空、`partialPhasePublished`不等于“首选改变”、checker不能从最后anchorComplete反推发布层等边界。当前`usedFallback`只表示首选点等于fallback，不代表结果来源；同一点的已比较/proof packet仍须用明确的`publishedStage`和`publicationKind`记录，不能标成fallback-only。

## 即时胜利例外

原生唯一立即胜利是普通anchor不发布规则的唯一强证据例外。仍要求V3、根apply后立即gameOver、完整原生计分、value=1、margin>0、至少两名存活玩家，并通过evaluateResponse及evaluate的post-check。本次完整response-prefix中所有变体均带proof，才可发布；不能跳过第二变体或失败检查。

晚到续弈终局、启发值接近或恰好等于1、平局、单剩余玩家及未完成原生计分均不能授proof。已完成的当前输入root proof不能被任何后续未证明的packet覆盖，包括完成的普通packet和未完成层；需要明确保留该证据的发布优先级，不能从历史实验或另一输入导入proof。例外发布不增加比较计数，也不宣称有完整TopN覆盖。未来新空腔终局回归须独立核winner/margin；旧32case不能重标为新规则通过。

## 必须保留的风险

h0可能选择贪吃、被切断或不利于后续应对的动作；多人尚未行动者的威胁没有被覆盖。额外全根浅扫也可能耗尽时间，使12/24阶段完全无法进入。fallback、根准备、原生落子/自动跳过和leaf仍可能吃满650ms，h0不保证完成首个比较。当前非终局节点/覆盖/可达性启发式也不是新空腔面积的精确评价。

因此只能把早期比较作为可用性问题单独检验；不能把大量C0算进旧C12/C24后宣称工作量等价、棋力增强或整步提速。如果保护深层完成量的门失败，关闭该候选，不能改门、挑人数或直接降低产品深度。

## 待冻结的有限验证提议

以下只是待审查范围，尚无fixture清单、checker、manifest或执行ID，不准据此直接运行：

- 固定小型正确性/战术/中断单元，覆盖新空腔自然终局的独立预期、PASS与Superko、即时胜利及反例、根/leaf/post-check中断、普通anchor与proof例外、两response-prefix及深层覆盖行为。任一非法输出、源污染、跨层混分、未完成根泄漏、proof回退或已知必胜/防败判断退步均拒绝。具体数量以事前完整清单冻结，不能用旧用例重新命名凑数。
- 8个固定新规则绑定的size15状态，3–6人各两个，每格AB/BA一次，共16对32请求；新参考版本[12,24]与候选[0,12,24]同场、同源、同650ms，唯一执行，无预热/重试。旧8快照只能作为原始物理状态来源：保留原来源hash、原始回执语义，缓存置为缺失；新规则恢复和原生状态/合法性验证须另有绑定，不能沿用旧终局标签或重放已完成轨迹。
- 候选4/5/6人各至少一半请求必须真正发布含比较的packet；整体零比较请求减少、各人数不增加。单独列C0/C12/C24、首次比较时刻及其horizon、实际发布层/覆盖、fallback-only/proof-only。不同horizon首比较时间不称等价搜索加速。
- C12和C24分别要求总体及各人数不低于同场参考；不能靠新增浅层计数抵消深层损失。这是当前提议的重要拒绝门，尚未通过或因结果而放宽。
- 每请求不超过1000ms；整体及各人数中位响应包络沿用`1.05*max(650,参考中位)`；全部cell/pair/顺序分组披露。设计完整有界短suite和精确来源/句柄/STOP边界，不能援引已失败的长任务监督准入。

上述有限门即使通过，也只允许进一步检验算法；生产采纳仍需有意义的棋力证据及新规则集成验证。长teacher cost/续局/训练继续未准入，不为这个候选扩建V4e监督框架。本轮不指定胜率、预计提速幅度或交付时间。

## 本轮读取身份和审查范围

下表是本轮静态读取的身份，不是完整未来实验manifest：

| 源 | SHA256 |
| --- | --- |
| GameEngine | `3b70b69c4c480117a4952b06c279054ec535268b4293b04b4d63f960ac4b0fca` |
| MultiplayerHardRuntime | `252452374945f9dcbb963a8201b83b163dbb8f8218542704aa20541c93f03c43` |
| MultiplayerHardRollout | `436096c1aa2147f589808330bd992e91c5d5eb9815b1c96e70a792fee539853a` |
| MultiplayerHardValue | `53f1f6f6d515538d73e31393e814b7b2e02c0fde8093d30142c1aaa1222247fb` |
| MultiplayerHardFallback | `0df510a7455f94c64d1d77db61b0acc31e14fefea661e83b2eb1c3e47e46a753` |
| MultiplayerSearch | `de2b68377c3297e046d97417c94d4d0df9b5c72d75c32762fc08f9bd6a88108f` |
| AIEngine | `e4305b1fa918482863995cd7c235daf610faa25dfc23e073746ffb27fc508380` |
| AIStateProtocol | `bd82e144304f429b354d7d7a722f1a691b7902a6e6e418f3739342191b5291a2` |

复用multiplayer_data核规则差异与旧证据边界，multiplayer_training提出单一候选及失败门，multiplayer_ui审查发布/中断/proof契约。全部只读源码、既有记录及元数据，没有游戏模块导入、构建、AI请求、fixture生成、训练、浏览器或产品写入。旧server41680保留。本轮设计不计为AI收益。
