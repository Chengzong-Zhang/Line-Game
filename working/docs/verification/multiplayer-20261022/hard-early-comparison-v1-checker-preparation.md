# 早期比较 V1：真实控制流检查器与有限战术预期准备

2026-10-24。**SOURCE_ONLY_PREPARATION / NOT_ADMITTED / NOT_RUN**。
本补记承接 `hard-early-comparison-v1-preparation.md`，不修改先前候选、14规则规格、46发布事件、设计或协议草案的冻结字节。
没有调用候选或适配器的源码变换，没有生成或导入游戏模块，没有执行本轮任何规则、发布、战术或性能单元。

## 已写的检查器源码

`web/tools/experiments/hard-early-comparison-v1-publication-adapter.mjs` 提供未来显式调用的三个入口：

- `prepareHardEarlyPublicationAdapter`：对已绑定候选输出增加精确文本插桩，返回 synthetic 与 native-root 两份待加载源码。它只在调用时才调用原候选变换，本轮调用数为零。
- `runHardEarlyPublicationCase`：以冻结46条表的独立预期驱动候选真实 `getTopMoves`、horizon/prefix循环、response cache、rank、publish、proof判定、DEADLINE捕获和返回；不另写一个发布reducer当候选。synthetic engine/leaf明确是mock，不作原生计分或战术证据。
- `createNativeRootChecker`：受控指定唯一root及fallback，保留实际原生apply、leaf、canonical评分、两次postcheck及proof谓词，返回真实packet、路径观察及是否超时。必须完成h0及其检查；保留h0结果不能冒称完成12/24。单根C=0，不计比较收益或择步棋力。

发布表的seed由同一synthetic请求内的规定前置阶段重放产生，然后核对边界packet；不直接赋予候选一个预制发布结果。
这是正确性case的一部分，不是外部预热或性能试跑。真实请求时间仍为650ms。
插桩后模块尚未生成，其语法、唯一锚点命中与行为均尚未运行验证。

`web/tools/experiments/hard-early-comparison-v1-rule-checker.mjs` 接收未来runner提供的绑定闭包及真实native-root callback。
它按14份既定输入检查4合成几何、9自然前缀和1Superko对照：原生动作/计数、精确占用/边/历史、独立面积/赢家/分数，以及候选实际终局proof。
回调前后检查caller深值、原引用、全部descriptor、prototype和序列化状态；缺少真实callback会拒绝，不静默跳过。
原生规则结果与synthetic发布结果分开记录。源码存在、解析通过和静审无must-fix都不是这些单元已通过。

## 共同一个局面的两种有限预期

`tactical-greedy-draft.{json,md}` 与 `tactical-defence-draft.{json,md}` 共用一个size9三人人工物理态。
不能把它们算成两个独立战术场景，也不主张自然可达。

BLACK加固D=(2,0)仍覆盖12点；扩张G=(6,0)覆盖16点。
手工空点连通分量给出的当前h0值为D=0.8459496783354163、G=0.8681083319781703。
差0.022158653642753934严格超过`.02`，有纯标量有理Taylor区间证书；这只说明D/G同层子集比较中G能越过D的sticky门槛。
没有计算或证明完整根集合中的首选、真实fallback anchor或真实响应policy会走哪一步。

G之后存在合法WHITE(2,0)切断及三个PASS结束的路径，面积B/W/P=1/9/1。
D之后手工列出全部13个WHITE合法MOVE及PASS，之后固定PASS终止，B保持12、W至多9、P=1。
因此D在这个“单次WHITE选择+固定后缀”的有限域内不败；它不是任意后续博弈的强制胜利。
本轮只写坐标、边、字面历史、后缀和独立预期，未执行这些路径。

## 仍然阻挡执行与采用

- 两战术草案没有绑定真实全部根选择、实际响应policy及必要后续应对范围，`TACTICAL_ADOPTION_UNADMITTED`保持。不能把限定PASS后缀或两个受控根的比较替代原战术门。
- 46事件原表不直接输入非有限/越界leaf值或非法native area；Error注入只检验错误传播，不能证明这些数值防线已被触发。需独立补充有限规格与适配检查后再审，不改原表expected。
- 尚无完整suite checker、成对测量/全部聚合门实现、parent outer、执行ID或执行manifest。新的准备来源清单仍不授权执行。
- 原8状态/16对32请求、650ms、C12/C24逐项不退、减少零比较和各人数发布门，及inner45/outer48/held49.5/关闭50秒均未改。未来完整协议/实现/来源/执行器必须再次独审冻结，再唯一执行。

下一步先解决上述实际覆盖缺口及适配器静审发现的问题，再接完整有限suite；不通过先跑pilot来发现预期。
准备本身没有AI收益；训练、数据轨迹、计时性能、棋力、浏览器和发布均无本轮新增。
产品当前包仍属另一路的`bea2a7c9`/`20261024-v3-pocket1`，本候选未接产品。旧失败/完成实验保持关闭，未推送部署。
