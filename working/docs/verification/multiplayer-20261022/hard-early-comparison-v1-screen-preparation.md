# Hard early comparison V1：数值防线与请求分析准备

2026-10-24。**SOURCE_ONLY_PREPARATION / NOT_ADMITTED / NOT_RUN**。
本次只新增源码文本、静态输入和独立审查，旧 candidate、14 个规则输入、46 个发布事件、
protocol-draft 及既有来源清单原字节保留。没有调用 transform、生成或导入游戏模块，
没有执行规则、发布、数值、战术 case、AI 请求或计时测试，也没有创建运行目录。
没有新的 AI 收益、棋力、训练、浏览器或产品结果。

## 已有明确输入的数值检查

`hard-early-comparison-v1-numeric-cases.json` 新增 18 个预先确定的输入：9 个非法 leaf、
6 个非法 native area 和 3 个合法边界对照。配套 numeric-adapter 以后将复用冻结发布适配器，
在候选原有两段数值校验前后加观察钩子，不改校验条件，也不手工抛出匹配错误伪造触发。

非法 leaf 从 controlledLeaf 返回；非法面积由 mock `_updateTerritories` 写入，
再由实际候选 canonicalAreas 校验。拒绝输入必须命中 before、未命中 after、保留原错误且无发布。
合法 leaf 0/1 只完成普通 anchor 并保留 fallback；合法面积 `[10,0,0]` 经过实际终局 leaf 算术，
得到 value1/margin1 的 proof-only，比较数仍为 0。对照在 PASS 根入口用原私有 DEADLINE 结束。
所有这些几何和评分来源均为 mock，只检数值防线与控制流，不是原生几何、速度或棋力证据。

这些仅为未执行规格；旧报告中“46 事件没有直接覆盖数值防线”的历史记录不修改。

## 完整请求记录的有限门

新 `hard-early-comparison-v1-screen-analysis.mjs` 只实现未来的记录检查与聚合。
本次没有调用其分析函数。它核固定 p3–6 × turn96/128、各 AB/BA 一次的 32 请求/16 对，
显式区分 C0/C12/C24、活动层、实际发布包、anchor-only、proof-only 与 fallback-only。
source-before/source-after/input-state 都必须有有效 SHA256；完整 fallback 同序比较。
本记录分析器仅接受这八份 size15 输入使用的 `interruptible-original-linear`；
该路径的 fallback-only 完整输出必须等于完整线性排名的前 5 项。
小盘三人 V4 的 fallback 可以继续比较并改变排序，不能套用这条输出断言或此分析器。

原门保持：p4/p5/p6 候选各至少 2/4 个最终包含比较；总零比较严格减少且各人数不增；
C12 与 C24 分别总体和各人数不退；每请求不超过 1000ms，整体及各人数候选中位数
不超过 `1.05 * max(650, reference median)`。全部 cell/pair/order 披露，双零 ratio=null。
函数返回 `REQUEST_RECORD_ANALYSIS_ONLY`，不能单独给运行准入或收益 PASS；
全部正确性/战术单元、完整来源绑定、原退出码及 45/48/49.5/50 秒闭合仍须另行满足。

## 参考实现观测的附加边界

新 `hard-early-comparison-v1-baseline-observer.mjs` 是尚未调用的精确文本变换：
在参考实际 published 赋值处同步记录所属 phase，结束时读取实际 published 数组。
普通新层 anchor 覆盖旧 published 的参考行为保留，不能从最后 anchor 或 usedFallback 猜来源。
它仅针对当前 anytime=true、单响应策略的 `[12,24]` 请求，未构造或运行生成代码。

**这会给参考加入观测开销。** 两个源码赋值位置在每次完成 anchor/challenger 时重复执行，
结束时还构造一个记录对象；共同 650ms 下的完成量可能受到影响。原评分、根顺序、
继续搜索和发布条件未改，不表示有截止时间的实际返回必定相同。
若未来使用它，正式协议和 manifest 必须预先明确绑定，报告必须称插桩参考对照；
不能把结果外推为未插桩产品提速，也不能把草案中“参考仅统一导入”的文字当成已覆盖此新增选择。
本说明是新增准备边界，不回写冻结草案或旧期望值。

## 战术范围仍未闭合

新 tactical-policy-draft 对原同一个人工 size9 三人局面列出 G 后全部 14 个 WHITE MOVE，
手工几何与精确 16 特征经纯标量点积预测：若完整枚举完成，真实策略唯一首选切点 `(2,0)`，
分值 3.8895103525，次名 `(0,2)` 为 0.8464203547。存在合法 MOVE 时该响应路径不把 PASS 排入。
这不是已观察到的 AI 行动，也不代表已验证原生特征或枚举性能。

新 tactical-root-domain-draft 列出完整 BLACK 根域（24 MOVE 加 PASS）及限定续行域的分类。
它与 D/G 草案仍共用一个物理场景；单次 WHITE 应对后强制 PASS 的赢家预期，
不能升级为真实 12/24 步策略、任意后续防败或独立远端玩家威胁证据。
完整 BLACK 选择及后续真实策略的独立战术采用判据仍缺失，**TACTICAL_ADOPTION_UNADMITTED**。
不以挑出安全根、mock 排名或参考一致替代原门，也不通过先 pilot 再补预期来绕过。

## 下一项有限工作

先补上述实际选择/真实后续战术判据，并确定独立远端威胁输入和预期。
之后才能接入完整 suite、父壳、唯一执行身份、完整 manifest 和正式冻结协议并独立审查。
现有 numeric/publication/rule/record helpers 不组成可执行准入，当前没有 run ID。
不重复已有数学、旧静审或关闭实验，不扩建监督框架，不自动启动长对战、teacher cost 或训练。

新准备来源清单与各静审报告只保存静态身份；辅助脚本的 `node --check` 只解析自身，
不验证替换锚点、生成模块或行为。现场产品仍属于另一任务的新空腔包，
本轮不改共享源或产品、不占计时计算窗口、不重复发送窗口释放消息。
