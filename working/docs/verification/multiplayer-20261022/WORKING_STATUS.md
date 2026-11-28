# 多人 AI 持续改进工作状态

这是可更新的工作索引，不是冻结实验协议或通过收据。更新于 2026-10-24。

## 最新本地产品修复：2–6 人防连续切断、主动连续切断和 PASS

- 双人 Minimax 现已在根层和递归层搜索 PASS，并加入有界的连续切断防守及主动第二刀支配规则；终局 PASS 使用原生面积和赢家。
- 2–6 人 Worker 会在 PASS 可立即终局且当前玩家唯一获胜时主动跳过；ModelFree 保留 PASS，多人 Hard 另有一个非终局战略 PASS 固定见证。探测使用隔离棋局和60ms同步软窗口，失败或超限回退。
- 3–6 人 Easy/Medium 的反切修补覆盖双规则、四个人数和两档难度共16个固定组合。多人证据只覆盖下一实际对手的完整回复域，不代表任意完整轮转都不可破解。
- v3 本地产品包及三份受控 Worker 收据已独立核验通过；没有总体胜率、浏览器时延、推送、部署或发布结论。旧 `hard-early-comparison-v1-r1` 保持永久关闭，未重跑。
- 末次进程核验中本轮相关 Worker 为0且无重复 Worker；历史 PID 41680 现已不存在，本轮没有启动或停止它。
- 详见 `ai-cut-pass-product-result-20261024.md`。

## 最新唯一运行：early-comparison suite FAIL_CLOSED，禁止重跑

- `hard-early-comparison-v1-r1`已唯一执行并关闭FAIL_CLOSED/NOT_RETRY。14规则、46发布、18数值及size6防守D分支共79/90单元完成；G分支在terminalG的PURPLE边集断言失败，实际多`1,1|4,1`。80条unit日志含1failure；32screen请求/16对、4战术factory、size8均0。不是NO_GAIN，收益门未评估，没有速度/棋力结论。见`hard-early-comparison-v1-suite-result.md`。
- 只读源码定位为手工oracle漏列：P20切断B根连接后B30/21/31被清空，行动方PURPLE原有crawl连接P11到P41。不是候选发布逻辑或新增其他玩家recrawl造成的证据。G后续controls/history/hash/domains/areas/winner未验证；PASS同边疑点仅静态且未执行。旧fixture/expected/静审/manifest/runner全不改，不补跑、不换ID重测。
- 执行前冻结`cf5d934c16a17ec059048c0bcf88ba5d3781f5f4`，10文件Git/working原字节一致；manifest b2f73c61、最终静审f2173eee，100来源/25生成模块前后相同。summary c67a56f4、outer d39a5787、write e7021254；raw树仍local。记录独审只证明收据一致，不把79部分完成变suitePASS。
- 父76244/FILETIME134372634467295724，Node子88896/FILETIME134372634493991611 exit1 held/reaped@5381.6223ms；外层无timeout/kill/STOP/error。子写后3130.4916、父receipt写后5864.7123、命令返回closed5886.4767、工具7079.0699ms分开；关闭时刻是root工具转录，非独立logger。原650/45/48/49.5/50不变，5.886秒不是AI请求性能。
- 权重fresh ACK；领土初次未ACK，澄清无需跨聊工具后在本聊天确认空闲、暂不计算/改源（无另锁机器）。两边已收到FAIL/窗口释放，不重复通知。旧server41680保留，本run无存活worker。新训练/长cost/续局/浏览器/产品/推送部署0。
- 下一步只读保留失败诊断与记录审计；已经完成的诊断不反复做。该候选此次唯一验证资格耗尽，不能修预期后重测或继续未到阶段。后续只有真正不同且有依据的算法方案可做静态研究，不能借改名绕过关闭门；无新实质变化保持安静。

## 最新完整 suite：实现与协议已接齐，等待最终独审冻结和计算交接

- 新 suite 接入14规则、46发布、18数值、5防守、7贪心单元及固定32请求；完整执行仍为一次、650ms与45/48/49.5/50s不变。没有调用transform/helper、生成游戏模块或运行用例。详见 `hard-early-comparison-v1-suite-preparation.md`。
- 100来源manifest新版本已编写；false准备态的独审与true最终态的独立绑定分开。技术开关不代表已执行，最终冻结和fresh计算交接前不得启动。旧96来源保持，旧冻结协议、预期及关闭实验不改。
- root对runner仅自身node --check exit0，对outer仅PowerShell Parser解析错误0；不是生成代码、游戏或AI验证。插桩参考开销明确披露；有限门即便以后通过也不授整体棋力、产品或长任务资格。

## 最新战术准备：完整浅层贪心失败与两步自然终局预期

- 新人工size8、自定义出生点B00/W22/P41的完整根仅D20、G60、PASS。完整h0的独立符号界给出vG-vD>113/3102>.02、PASS<D，任何合法entry anchor都选G；完整12/24层则应选D。仅为源码/手工条件预期，未执行、不主张自然可达，不替代默认8状态screen或教师准入。详见 `hard-early-comparison-v1-greedy-custom-preparation.md`。
- D后W/P自动跳过→B60→P40自然终局15/11/10、B独赢；另一合法P50亦终局15/11/9、B独赢。G/PASS后W20→P30自然终局8/12/11、W独赢。每条根后恰有2个实际动作，自动跳过不计；全部根后仍live，不能授立即根胜proof。D的两种P应对均核，不以策略一致代替胜负预期。
- size8默认V1/linear；P40/P50独立16特征给出V1分差>.09，条件预测P40。未来使用同一Search模块的multiplayerMoveFeatures核原生前后特征和argmax，非Runtime内部动作trace。完整域补入切断后非当前WHITE的60；实际P30随后封死该路，续行结论不变。
- 11状态/4分支/14字面history哈希固定，源显式边闭包完整，不借缺边制造反例。新checker仅源码，计划各侧一次真实factory请求及4原生分支；保留阶段/packet、深值/引用/描述符/原型隔离和已知PASS负无穷编码。旧86来源及冻结材料保持；新源稿/检查器独审与身份信息见同前缀准备文件。
- 最终checker35217B/d440fb58；旧7385766e及最终版各自身语法解析exit0，后一次仅澄清预期策略收据非内部trace。联合review15746B/7e8c2b96核22绑定、无静态must-fix，不是行为通过。`greedy-custom-inputs.json`32789B/6a0ed805末核96/96（旧86+6本轮证据+4自定义配置/原teacher边界支持源），排除可变状态头，仍非执行manifest；11运行模块闭包未扩大。
- 状态仍SOURCE_ONLY_TACTICAL_PREPARATION / NOT_ADMITTED / NOT_RUN。完整suite、outer、正式协议/manifest/唯一执行ID及独立冻结准入仍待完成；此前不导入游戏、不调用transform/helper、不pilot或预热。原650ms/8状态32请求收益门及45/48/49.5/50s不变，不把静态反例当新棋力或提速。

## 最新短续行准备：独立 size6 防守输入，贪心反例仍缺

- 新人工 size6 局面完整 BLACK 根域为 D(1,2)、G(3,1) 与 PASS。按完整枚举且有 MOVE 不主动 PASS 的实际策略，D→W02→P03→B31 后自然终局 B9/W3/P7；G/PASS→W 自动跳过→P20 后自然终局 B3/W3/P13。全部是手工/源码条件预期，未执行，不主张自然可达或任意对手策略必胜。D有3次实际响应，G/PASS仅1次，不把自动跳过计作动作。两败支只同棋盘/面积，显式边及历史分别保存。
- 独审纠正最初遗漏的 B31：中间 B8/W3/P8 不是终局，先前临时保平说法已撤回；还补正 D→W02 后非当前 WHITE 可攻 B_LINE11 的域。新稿保留修正史。size6 默认 V1/linear，不套 size9 V4/V2。
- 三根完整 h0 的符号界证明 D>4/9、G<1/3、PASS更低，任意anchor都越过 .02 选择D。因此这仅补防守正例，不能填独立贪心失败缺口。另一 size9 延伸未闭合，不写成有效fixture。详见 `hard-early-comparison-v1-forced-cut-preparation.md`。
- 新 fixture/checker 仍仅源码准备；不调用游戏、变换、检查器或AI，不生成模块、不pilot。下一步补独立贪心完整合法输入及真实后续预期，之后才冻结完整suite/正式协议/manifest/唯一run ID/有界父壳。原收益门和650ms/45/48/49.5/50s不变。旧冻结材料、产品与共享改动保持，本轮速度/棋力/训练/新轨迹/浏览器/发布0。
- 新 `forced-cut-checker.mjs` 26796B（cfc08afe）仅自身语法解析 exit0；联合 `forced-cut-static-review.json`（20ffbb53）核16绑定并保留修正史，非运行通过。`forced-cut-inputs.json` 29696B（27748513）继承旧80并增至86来源，逐项字节与SHA匹配、排除两可变状态头，仍不是执行manifest。未来收据须保留实际phase和candidate packet，PASS baseScore负无穷显式编码；不能用JSON静默null丢证据。

## 最新战术补记：更正size9策略绑定，完整h0不支持旧贪心解释

- 发现先前把V1 WHITE特征表解释成默认size9 Hard主搜索策略的绑定错误。当前源码HardResources→[5,7,9]→V4-round12，主Rollout使用其顶层V2权重；V1仅属V4 fallback一条对手分支。新 `tactical-policy-route-correction` 保留旧文件并明确勘误。正确V2标量仍预测G后cut(2,0)唯一第一（1.5844363501，次名-1.7367710533），相同动作不能消除错误；没有观察实际请求。size15固定screen仍V1，不因此改门或重跑。
- 新 `tactical-h0-draft` 补全25根手工几何/metrics；UI独审。新 `tactical-h0-selection-proof` 用新增3值的纯有理界和G单独上界证明：整个h0完成时，anchor=(0,4)则保留它，其余anchor全选(0,6)。无需知道实际V4 anchor；未完成h0、后续h12/h24及最终返回不受此完整层结论覆盖。旧D/G Taylor未重跑，游戏/AI执行0。
- 两个完整h0可能选择均属旧一次WHITE+固定PASS域的防守集合。D/G子集G胜D不能当本局面完整h0贪心失败反例；原完整战术门仍未准入。独立合法远端威胁场景仍缺，size5手工尝试因敌出生点保护违规在静态阶段拒绝，未入fixture或执行；放大后唯一应对/胜负条件不再成立，不编造预期。
- 下一步聚焦合法、少分支的独立威胁/贪心检验及真实后续策略有限预期，不重做已完成25根/路由/数学，不为未知V4 anchor造答案。完整suite/outer/正式协议/manifest/run ID仍无；不pilot、不放宽650ms/45/48/49.5/50s或原收益门。详见 `hard-early-comparison-v1-tactical-preparation.md` 与新静态库存；全部旧冻结材料/关闭实验/共享产品保持。新训练、轨迹、性能、棋力、浏览器、发布0，旧server41680保留，无窗口占用或重复释放通知。

## 最新准备补记：18数值输入、完整根域与记录分析，仍未运行

- 新增18数值guard规格及numeric-adapter源码：9非法leaf、6非法native area、3合法边界。未来须让实际候选原guard读取mock坏值并核前后钩子，不能手工抛同名错误；当前执行0。原candidate/14规则/46发布及旧适配器原字节保持。
- 同一人工局面的完整BLACK域为24 MOVE+PASS；10根仅在“一次WHITE选择后固定PASS”域内保住胜利，另15根存在cut+PASS失败线。真实策略/任意后续仍25根未知。G后完整14个WHITE MOVE的静态特征/权重证明真实策略唯一首选cut(2,0)，不等于已观察执行。WHITE(0,7)见证已修为EMPTY或WHITE_LINE两分支。完整h0还缺其余23根metrics/分数、实际fallback anchor和选择，真实后续/独立远端威胁亦缺；战术采用仍UNADMITTED。
- 新增baseline-observer及screen-analysis源码：实际published赋值指针记录，不从最后anchor/usedFallback猜来源；32请求固定序列、C0/C12/C24及实际packet/全格/全对/顺序门保持。分析器仅接受size15 original-linear，明确拒绝小盘V4；补有效source/input hash及完整fallback-only输出断言。参考每完成根加观测赋值，开销可能改变650ms内完成量，未来正式协议须明确绑插桩参考，不能称未插桩产品提速。
- 三个新helper仅自身语法解析通过，未调用函数、transform或生成模块。静审报告是源码证据，不是数值/规则/发布/性能通过。详见 `hard-early-comparison-v1-screen-preparation.md` 与新 `screen-inputs.json`；后者仍非执行manifest。没有完整suite、outer、run ID或运行准入，不扩建监督框架。
- 下一步聚焦尚缺的23根静态h0输入与实际anchor/后续战术判据，再接完整有限suite并独立冻结；不重算已有Taylor或已完成静审，不先pilot补预期。所有旧关闭实验保持关闭。新训练/轨迹/性能/棋力/浏览器/发布0；无本候选worker，旧server41680保留，未占计时窗口、不重复窗口释放通知；共享产品源未改，不推送部署。

## 最新准备补记：候选控制流适配器与有限战术草案，仍未准入

- 新增 `hard-early-comparison-v1-publication-adapter.mjs` 和 `rule-checker.mjs` 源码：46发布事件计划驱动真实候选循环/发布/catch，14规则输入计划经真实原生单根leaf/proof检查。seed只在同一synthetic用例内重放规定前置阶段，原生单根C=0；所有真实请求仍650ms。实际transform/生成/游戏导入/用例执行均0，`node --check`只解析辅助脚本，不证明生成模块或行为。
- 两个战术draft共用同一个size9人工物理态。D=(2,0)加固、G=(6,0)扩张，独立h0值差0.02215865>.02有纯标量有理Taylor区间证书。G存在WHITE切断+固定PASS后缀的1/9/1败局；D后全部13个WHITE MOVE及PASS配固定后缀，B12/W<=9/P1。只能证明D/G子集和有限回应域，不是两个独立场景、全根实际首选或任意后续防败；战术采用仍UNADMITTED。
- 尚缺实际全根/响应policy战术判据、非法leaf/native area数值直触发规格、完整suite/成对聚合/outer/执行ID/manifest；已有Error注入不替代数值防线。原收益门、650ms及45/48/49.5/50s边界未改。下一步补这些具体缺口后重新完整独审冻结，不先pilot。
- 同前缀 `checker-preparation.md` 解释范围；新的静审报告与准备inputs只绑定源码文本及规格。旧candidate/14fixtures/46events/39输入清单/全部历史冻结文件保持；产品新空腔包仍另一路`bea2a7c9`，本轮没有AI收益或产品写入。
- 本轮训练/新轨迹/性能/棋力/浏览器/发布均0；无候选worker，旧server41680保留，未占计时窗口，不重复通知其他聊天释放。共享脏树保留，不推送部署。

## 最新准备：早期比较源码变换已写，尚未执行准入

- `hard-early-comparison-v1-candidate.mjs` 已实现隔离 Runtime/Rollout 文本变换，未调用、未生成游戏模块、未导入游戏或请求AI。状态 `IMPLEMENTED_AS_TEXT_TRANSFORM_NOT_EXECUTED / NOT_ADMITTED`；产品源未改。
- `[0,12,24]`、同层完整比较原子发布、普通anchor保留旧packet、完整原生立即胜proof保留、仅DEADLINE可返回旧结果、显式来源/覆盖与C0/C12/C24均已编码；首次比较计时包含fallback，原生面积补整数/范围校验。语法检查只覆盖transform本身，不证明生成模块或行为。
- 同前缀 `protocol-draft.md`、`fixtures.json`、`publication-cases.json` 是待执行规格：4人工空腔、9自然前缀、1Superko及46发布控制事件，均未执行。size9三人两次B落子闭合三角+PASS的自然空腔独立预期15/1/1、margin14/45经两代理静查；不能当原生回归通过。独立战术胜负预期、真实控制流adapter、checker/outer/执行ID/正式准入manifest仍缺，不能先pilot或把mock当战术证据。下一步聚焦有限战术反例与实际checker，不扩监督框架。
- **当前包已有外部更新：** 读取`bea2a7c9`/240388B/tag`20261024-v3-pocket1`；manifest和本地sourceMap的GameEngine已为`3b70b69c`。此前“当前仍v7旧引擎”现在只作历史。既有Node源/路由、8size5开链计分、40配置18非零包契约PASS收据只读，未重跑/独立重算；manifest仍verified=false，无浏览器/棋力验收。本轮`product-readback.json`记录精确文件身份。
- 准备说明 `hard-early-comparison-v1-preparation.md`。本轮新训练/轨迹/性能执行/棋力/浏览器/发布均0；旧失败及完成实验不重跑，旧server41680保留，未占计算计时窗口。

## 最新静态接续：新计分回合完成，早期比较方案尚未实现

- 领土聊天回合`01a16987-b5b6-7900-b21e-e15e3044b6ca`已完成/idle；本轮读其规则/指南核验记录并静查代码，未重跑。GameEngine仍`3b70b69c`，旧V3本已计开链，新变化是全部友点作墙后的敌点排除空腔计分。旧Hard bundle仍`b9a05c8d`/旧引擎，不用同名V3冒充语义一致。
- 单一候选设计见`hard-early-comparison-v1-design.md`：隔离[0,12,24]，h0只根动作/原生自动skip后原leaf，不模拟策略响应。保留650ms/全根/PASS/fallback/.02和自然即时独赢；新增浅层是算法变化，无棋力不降或速度承诺。活动层与发布packet分开，普通新层anchor不抹旧比较；完整prefix原生唯一立即胜proof可例外发布且比较数为0。
- C0/C12/C24、实际发布层/覆盖/proof-only必须分开；不能把浅层计数堆入总C证明等价收益。提议要求减少零比较且各人数不退，同时保护C12/C24总体及各人数；没有任何门被执行或通过。额外浅层可能饿死深层，是明确拒绝风险。
- 现有新规则donut测试只是单六点环helper样例；旧8快照只能保留为物理状态来源，旧评分/终局标签/立即胜32case不能直接继承。未来基线与候选须同绑新源码、新恢复/自然终局边界；不混入旧边JSON候选、不用旧generated目录。尚无新实现、正式协议、manifest或执行ID，不直接运行或改产品。
- 本轮仅源码/记录静读与设计文档，游戏导入/生成/请求/训练/浏览器/发布均0。旧NO_GAIN/全部旧实验保持关闭。下一步先把此单一设计收敛为可审查的有界新协议及fixture预期，尤其新空腔终局/中断发布反例；未冻结前不执行。长cost/续局/训练/V4e继续不准入。

## 最新接续：完整 Hard 候选验证 NO_GAIN，已关闭，不接产品

- 唯一 `opponent-edge-json-hard-v1-r1` 已完成32请求/16对，完整比较18→18、零比较12/16→12/16，未达原严格增加且>=1.05门。正确性和响应包络通过不等于收益通过；exit1为事前NO_GAIN退出码，无崩溃、外层无超时/强停（Hard内部触及预算）。禁止重跑、改门、挑人数或有利顺序。
- p3-t96比较8→7，p3-t128为10→11；AB分组9→8，BA分组9→10，完全抵消。p4–6每侧各4/4零比较且无anchor；总completedPhases2→1。16对完整fallback相同、14对同进度完整输出相同，全部32源状态/引用/描述符及合法性检查通过。全部16对首选相同不是棋力证据。
- p4–6合计24请求均完成完整fallback并复用根排序，只做2–5个模拟动作，首个12步根续弈未完成；完整moves等于各自fullRanking前5。无叶点评估/原生计分完成，不能把未细分余量归因hash/geometry/scoring。局部枚举8%没有转化为完整Hard收益。
- 原650ms/[12,24]/.02/全根/PASS/v7独赢保护和inner45s、outer48/49.5/50s保持。请求中位651.1459→651.02785ms、最大652.8455→654.6046ms，只属本机8状态。Node23104/FILETIME134372448679005915独立held退出1@27236.121ms，写收据后27595.7451ms；closed27617.522及工具28327.0459仅root转录。48journal行/22生成模块留local。
- 本run首尾产品v7/三核心/HardRollout/OnlineApp/bundle保持，无新训练/轨迹/棋力/浏览器/发布。两授权聊天已收到结果与窗口释放，不重复发送；执行前只有权重聊天fresh ACK，领土聊天空回复不当确认，具体协调依据见execution-observation。旧server41680保留，无本run worker。
- **归档期间另有规则改源：**领土聊天在窗口释放后接到用户新的洞/空腔/开链计分要求；GameEngine当前观察为`3b70b69c4c480117a4952b06c279054ec535268b4293b04b4d63f960ac4b0fca`，不再是run绑定`3351258b`。独立记录审计首次完成PASS，后续`--check`在source绑定按预期拒绝；原PASS/旧expected均保留，不冒称当前复查通过。v7 bundle仍旧`b9a05c8d`，不覆盖这次规则变动。已协调稳定源码回传，后续先核其最终hash和规则语义，再另行绑定，不能复跑旧候选或继承旧验证。
- 结果 `opponent-edge-json-hard-v1-result.md`；summary `737c03ae`、outer `ac0a2c07`、write-observation `c8d7bf87`。下一轮只先静态设计可较早完成同口径比较的独立算法；短视野是算法变化，须单独协议/正确性/收益/棋力验证，不直接改产品或降低旧门。若保持[12,24]全语义，现有证据不足以指定下一等价热点优化。旧cost/续局/训练和V4e继续不准入。

## 此前准备记录：完整 Hard 候选已在上方唯一执行关闭

- 新`opponent-edge-json-hard-v1`只做准备：协议、30来源manifest、checker和独立父壳已写；8个既有V3 size15局面、16对/32请求，仍650ms/[12,24]/.02/全根/立即独赢保护。不重复局部枚举24对。
- 以完整根比较总数严格增加且>=1.05、各人数不退步、零比较数不增加及响应包络为有限门；累计比较不等于最新发布层覆盖，额外记录anchor-only。不是棋力或整步8%提速结论。
- 静态解决Node隔离加载query串导致同名模块多实例的问题：双方统一到产品构建器同样的无query basename单实例，记录精确import变换；只有Engine/Search算法不同。11源逐项对当前v7构建manifest一致，实际两个policy JSON绑定。
- manifest`3663e1dc`、protocol`31b7b38d`、checker`c672de68`、outer`ef097564`；Node仅`--check`、PS仅ParseFile通过，不执行脚本体。独审见`opponent-edge-json-hard-v1-static-review.json`；准备说明`opponent-edge-json-hard-v1-preparation.md`。
- 本轮没有生成模块、创建runDir、游戏请求或计算窗口占用；产品三源/HardRollout/v7 bundle/OnlineApp保持。数据/训练/性能/棋力/浏览器/发布没有新运行结果。
- 未来唯一`opponent-edge-json-hard-v1-r1`须先核30项来源、真实进程和窗口交接；inner45s/outer48s/held退出49.5s/完整关闭50s，STOP/PAUSE关闭本次不resume。旧server41680保留；所有旧失败/完成实验和V4e/teacher准入边界保持。不得把准备或静审当运行通过。

## 最新接续：边 JSON 内容复用有限筛查通过，尚未接入产品

- 唯一 `multiplayer-hash-v3-v1-r1` 诊断已关闭：8原生V3状态、652候选/10432特征相同；非攻击原生hash含计数72.3892ms，占instrumented枚举12.289%，不是可节省比例。9文件归档 `404686e`，不重跑。
- 独立候选 `opponent-edge-json-v1-r1` 首次实际执行完成：29正确性单元、24对枚举，overall median ratio1.0803229624/paired节省中位2.0789ms；原门>=1.05且各人数>=1通过。p3/p4/p5/p6为1.155571/1.001342/1.042365/1.080323；4人近中性、3/8格退步，不能写所有状态更快。
- 缓存只活在一次枚举，每次核当前原生字符串Set实际内容，actor现算，攻击/自定义hash等回原；失配后永久禁用该枚举复用。产品Engine/Search/Hard、v7 bundle/tag、候选/深度/预算均未改。没有完整Hard、棋力、浏览器或普遍秒内验收。
- 首父壳仅因checker在静审hash后新增3组断言/字段而dispatch前拒绝，0runDir/Node/case/pair。旧壳`4c51fe9e`和拒绝收据保留；旧checker`39df78`由删除这些新增项精确重建，不是常量格式一行之差。最终`30fe6166`重新静审，单独bound壳`37eff5c7`仅换绑定后才首次实际执行；内部7.4165s/outer8.1414s exit0已回收，无timeout，未加限或重跑。
- 结果 `opponent-edge-json-v1-result.md`；summary `0cdac3e1`，outer `5e062059`，patch `6255458e`，协议 `ed0e1c09`。完整raw/generated modules/log留local。此次有限筛查通过只允许单独完整Hard验证，不直接准入产品，不恢复cost/训练/V4e。
- 下一步须绑定v7完整依赖，固定有限完整Hard正确性与收益门，同时看完成根比较与时间，不能重复24对挑结果。任意自定义grid.get/orderedPoints.cells副作用未覆盖；候选在grid扫描前准备edgeJSON，原生在grid扫描后读edges，此顺序限制必须在产品接入前处理或明确安全范围。
- 两授权聊天已收到结果和计算窗口释放，本轮计算结束；训练/新数据/棋力/浏览器/发布均无新增。

## 最新接续：Hard 立即独赢选择修复，32 短回归与 v7 本地包通过

- 收敛工具投入，未开 V4e/cost/训练/对局。只保护已经完成的 V3 根动作自然独赢，不增加探测或原生评分、不改预算/深度/候选。
- 唯一 `hard-immediate-win-v1-r1` 32/32 PASS；8 个 threshold1 受控局面由旧 placement 改为获胜 PASS，8 个默认 .02 局面新旧本来都 PASS。没有默认自然输棋或胜率提升证明。
- 16 完整获胜对照工作计数相同，非触发负例输出一致；anytime 第二前缀中断因 incumbent 改变多一个缓存终局叶，不能声称全部执行轨迹不变。故障注入边界和原生计分分别报告。
- 子进程 exit0/回收，outer2534.4103ms；v7 构建及 Node 包检查合计9200.045ms/exit0/无timeout。以上是工具时间，非 AI 速度数据。
- 当前本地包 `hard-application-build-v7-terminal-win`：238859B、`b9a05c8d0e1a4dd85a5e72141f20ec2d71e3f2e84beee074052d3928243da8c1`，tag `20261023-hardbundle6-terminal-win`。40配置/18非零请求通过；本轮未做真实浏览器测试，旧r4仅属于v6。终极仍拒绝。
- 结果及紧凑独审：`hard-immediate-win-v1-result.md`、`hard-immediate-win-v1-audit.json`、`hard-immediate-win-v1-integration-audit.json`。原全量result/journal/partial与日志保留本地，不提交。OnlineApp共享改动不混入，单行patch归档。大盘首次完整比较问题未解决。


## 最新接续：V4d 配置修复进入 Main，独立模块观察未通过，已关闭

- 唯一 `v3-cost-compiled-host-v4d-r1` FAIL/CLOSED，不重跑不改冻结字节。新模板移除冲突的 applyPatches，Main/core/fixture/旧模板保持。静审20项通过；prepare实际401来源/174编译输入/168refs/184target/186bootstrap/9copies，manifest `a965b385…`。
- Emit唯一1次成功，DLL仍77312B/`28a9d8ad…`，新runtimeconfig171B/`cd3e3492…`，实际20options及177前后输入保持。首normal确已进入Main，401来源完成，子进程自报.NET8.0.21及native模块，native Job/deadline已执行，READY自报1875.6011ms/observer1956.03ms。
- checker独立Process.Modules count/path断言失败，实际matches/失败模块未存，不能断言加载错模块或已证明退出竞争。无ACK_READY，原2秒准入关闭，0Node派发；1失败关闭/0通过/4未跑。空Job终止不是stress kill通过。首独立held退出2867.5617ms/exit1、最后2879.5053ms；STOP文件存在而较早快照stopWritten=false须分开。
- case self-close2953.7966ms、outer按caseQPC接收2992.4451ms。outer独立观察checker exit1于14900.261ms；工具OUTER_CLOSED16275.413ms为root转录，非独立logger。29journal/10stdout，无observer强停或fallback；产品源保持。原时限不变，真实cost/续局/训练/产品新增均0。
- 独审40/40证据一致，机制仍FAIL；audit `dde6850a…`，静析 `c38b8e78…`。数组顺序不是该断言原因；READY接收仅余43.97ms，退出竞争未证实。
- 结果 `v3-cost-compiled-host-v4d-r1-result.md`；独审及静析同前缀另存。用户询问耗时和成效，已明确说明近期主要修实验工具、没有新AI收益，完整四档及复杂盘秒内仍未交付。不得把检查/提交数量当产品成果，下一步应收敛工具投入，依据已有失败定位具体问题，不直接cost或训练。

## 最新接续：V4c 构建成功，首场宿主拒绝运行配置，已关闭

- 新协议 `v3-cost-compiled-host-v4c-protocol.md` 及实现已完成，现有三个代理分别实现、独审和核对生命周期。仅新建 V4c 文件，父 V4b 原字节保留；显式传第 3 参数 `guardian-v4.dll`，并在唯一 Compilation.Create 前保存真实构造选项。
- Data/UI 独立静审已完成且无 must-fix，review `022af386…`。唯一 metadata prepare exit0，实际 393 来源/174 编译输入/168 refs/184 target/186 bootstrap/9 copies，manifest `12e274e253ae1bf6f71bd0358ac4f293b10cb694d1589ecd42d2b008e79bd865` 已冻结；准备阶段未编译或启动候选。
- **唯一 `v3-cost-compiled-host-v4c-r1` 已完整 FAIL/CLOSED，不重跑、不改冻结字节。** display1/1及唯一Emit1成功，实际20选项保存，ModuleName=guardian-v4.dll、keyContainer为空串/keyFile=null；before/after各177，DLL77312B/`28a9d8ad…`，父.NET10 helper加载成功（未调用Main），runtimeconfig输出198B。
- 首normal的parent bootstrap191项于case+559.8897ms完成；fresh dotnet PID22792/FILETIME134372308107771482启动后拒绝rollForward与applyPatches并用。independent-witness初次proof702.2105ms、最后770.4203ms，exit2147516563；无fallback/终止请求。仅1个失败关闭case/0通过/余4未跑，Node/Main未进入，child CoreCLR/native模块身份未验证。case close980.9771ms，outer按case QPC接收1003.6935ms；5行journal留local。
- outer held checker PID92696/FILETIME134372308010079385独立exit1@13130.199ms；OUTER_CLOSED14565.2227ms/工具exit1仅root转录，非独立outer logger。无强停、源码保持、仅旧server41680。原2/4/5/6/55/60/reserve3不变；build4705.3866ms非纯Emit。真实cost/续局/训练/产品仍0，两授权会话已收到结果和窗口释放。
- 结果 `v3-cost-compiled-host-v4c-r1-result.md` 与原字节compact receipts已保存。独审同前缀 `independent-audit.json` SHA `8275673c…`，39/39证据一致，机制仍FAIL_FIRST_HOST_RUNTIME_CONFIG_BEFORE_MAIN；重核393来源/386父roles/174metadata/168refs/177前后输入/20实际options/有效PE/5行journal链/10stdout/5copy及独立退出。下一步仅据明确runtimeconfig冲突设计新版本，保留精确runtime身份与全部时限；不得修改旧模板或重跑，尚无V4d。机制成功也不自动准入真实cost。
- 静析同前缀 `failure-static-analysis.md` SHA `38e79c98…` 已完成：严格四字段条件在preparer/checker，Main仅一般等价/hash绑定且固定输出槽，未硬编码四字段。因此最小新修订可保留Main原字节，新增三字段模板（tfm net8.0/framework8.0.21/rollForward Disable，去掉applyPatches）并改新脚本的严格契约与模板路径；不删类型/等价/哈希/实际runtime和native模块校验，不同时接受两种配置，不隐式试跑。尚未实现或验证此建议。

## 已有接续：V4b 接口修复通过，唯一 Emit 因模块名为空失败

- **唯一 `v3-cost-compiled-host-v4b-r1` 已完整结束 FAIL，不重跑、不改冻结实现。** 仅修 V4 的 ISymbol 显式接口调用，保留 Main/core/fixture/config 原字节、全部父 379 来源及原时限；新版本身份与同 run 跨版本共享互斥经独审。manifest `696ff637…` 实际绑定 386 来源、174 编译输入/168 refs、184 target/186 bootstrap、9 source copies，旧 V3 retainedBaseline 仍为 183 项。
- display 方法实际调用 1/1 并返回正确入口类型，完整 entryPoint/signature 已记录。随后唯一 Emit attempt/actual 均 1、completed=true，但 `emitSucceeded=false`，诊断为 `error CS7087: Invalid module name: Name cannot be empty.`；整体仍失败。留下 0-byte `guardian-v4.dll`，不是文件不存在，也不是有效程序集；runtimeconfig 未生成、helper 未加载、0/5 场景启动、0 guardian/controlled Node。177 项 input-before、0 项 input-after；不可说完整构建首尾复查通过。
- outer 独立 retained checker 观察 exit1 于 +11134.043 ms，无强停、源码保持。OUTER_CLOSED +12808.2849 ms/工具 exit1 是 root 转录而非独立 outer logger。build 内部区间 4248.7354 ms，BEFORE/AFTER 阶段也不等于纯 Emit 耗时；没有进入 case，不能评判新 guardian 或 2/4/5/6 秒效果。现场只旧 server41680，未停止。
- 紧凑原字节证据 `v3-cost-compiled-host-v4b-r1-{manifest,envelope,build,checker,outer,execution-observation}.json`；结果、独审与静态分析同前缀。下一步仅据 CS7087 及实际编译器选项构造证据提出新修订，不能改旧期望 hash、反复换 run 或加预算。真实 cost/16 续局/新训练/产品变化仍 0；终极未解锁，两授权聊天已收到失败和窗口释放。
- 独立审计 `v3-cost-compiled-host-v4b-r1-independent-audit.json` SHA `b1f7ac79…`，35/35 证据一致，机制仍 FAIL；另有 UI 报告边界复核。静析 `v3-cost-compiled-host-v4b-r1-failure-static-analysis.md` SHA `45456ff7…` 定位第 3 参数 moduleName 原样保存后触发 CS7087 的路径；旧null转空串仍是推断。其建议后由上述V4c实现并唯一执行；V4c实际选项不能回填V4b未保存属性，旧失败与原时限保持。

## 已有接续：V4 编译宿主在入口符号绑定处失败，未进入 Emit 或场景

- **唯一 `v3-cost-compiled-host-v4-r1` 已结束 FAIL，不重跑、不改冻结实现。** 新机制保留原 native core/Node fixture，以一次 ConsoleApplication 构建和每场 fresh dotnet 替换 PowerShell guardian 控制入口；完整设计及实现独审后才冻结并执行。manifest `f04b9f8f…` 绑定 379 来源、174 编译输入（168 个 net8 implementation references）、184 target 文件、186 bootstrap 文件及 10 份原字节副本；原 183 项全部保留，原 2/4/5/6/60 秒不改。
- 唯一构建任务已创建语法树与 Compilation，保存 168 项实际 references；读取入口类型名称时 PowerShell 报 `Cannot find an overload for "ToDisplayString" and the argument count: "1"`。这不是 C# 编译诊断或时限触发。`emitAttempted=false`、actual Emit 两个计数均 0，未生成 DLL/runtimeconfig，未加载 helper，0/5 场景启动、0 controlled Node；没有验证新 guardian 启动或原生 Job 能力。input-before 177 项，input-after 0，不能说完整构建首尾校验通过。
- checker 退出 1，outer 独立 retained process 观察退出为 +9549.1528 ms；`OUTER_CLOSED` +10924.1561 ms、工具 exit1 为 root 转录，非新增独立 logger。outer 无强停并核源码未变，现场仅旧 server41680。保留 `*-manifest/envelope/build/checker/outer/execution-observation.json`；原始执行树和 stdout/stderr 留 local，均不恢复。
- 独立只读审计 `v3-cost-compiled-host-v4-r1-independent-audit.json` SHA `01187f23…` 已完成，30/30 项证据一致，机制仍 FAIL。下一版仅围绕已有元数据证明的接口绑定错误做显式新修订，不能对同码换 run 重试，不能把本轮 0 Emit 写成没有任何编译准备。静态分析入口 `v3-cost-compiled-host-v4-r1-failure-static-analysis.md`；结果入口 `v3-cost-compiled-host-v4-r1-result.md`。即使后续合成机制通过，真实 kill/proposal/continuation 恢复仍需单独补齐，V1 prepare 不接纳这些机制收据。
- **真实 cost 0、16 续局 0、新训练 0、产品变化 0。** 产品三源及 v6-defense 包保持，终极未解锁；两已授权聊天已收到失败与计算窗口释放。旧训练/棋力/收益失败及 V1/V2/V3 机制均保持关闭。

## 已有接续：共享构建完成，V3 首场仍在来源检查时触及原准入门

- **唯一 `v3-cost-job-deadline-v3-r1` 已结束并关闭，不重跑、不改冻结源码。** 新协议将唯一共享编译纳入原 60 秒总限，各场仍从新 guardian 启动前计原 2/4/5/6 秒。183 来源、173 编译输入（含 167 references）、8 原字节快照，manifest `da87184a…`。独立静审后才执行；不是旧 V2 冷编译契约通过。
- 唯一 Add-Type 调用完成并加载，DLL `3c16a09b…`、37888 bytes；前后阶段间隔 1426.9105 ms。首次 normal 的 source sweep 在第 156/183 项完成时到 case +2000.1858 ms，随后 +2021.0369 ms 发出 STOP 准入拒绝。partial sweep 646.8992 ms 包含检查/路径/输出/读取/hash/调度，不能称纯 hash。没有 Node root 创建，未进入 guardian DLL load 或 Guardian.Run；0/5 PASS、1 个失败场景关闭、其余四场未运行。
- 本次失败清理成功，已落盘原生终止调用结果和独立句柄 signaled/exitCode3758096390，首次 held exit +2132.2006 ms、最后独立 proof +2142.9685 ms；补上此前退出取证缺口，但未验证 native-error / UNKNOWN / 原子 Job 路径。16 行 case journal 封存一致，后续没有追加。case 自报 close +2236.74 ms、outer 接收 QPC 重算 +2278.0925 ms，均不能代替机制通过。
- outer Stopwatch 观察 checker exit1/+8751.3531 ms，返回 `OUTER_CLOSED` +9629.4323 ms/工具 exit1，未 outer 强停；最终事件是 root 转录，非额外独立 logger。outer 预先采集 QPC 与 Stopwatch 启动差约3.85ms，结果分别标明。现场无该 run 进程，只保留旧静态 server41680。三产品源、模型、预算和 v6-defense bundle 不变。
- 紧凑证据为 `v3-cost-job-deadline-v3-r1-{manifest,envelope,build,checker,normal-case,outer,execution-observation}.json`，独审 `v3-cost-job-deadline-v3-r1-independent-audit.json` SHA `77ef3057…`，29/29 证据检查一致，仍为机制 FAIL；结果与静态后续分析为同前缀 `result.md` / `failure-static-analysis.md`。原 DLL、执行树与日志仅保留本地，观测收据 CRLF 用精确属性保护。
- **真实 cost 0、16 续局 0、新训练 0、产品变化 0。** 两个已授权聊天已收到窗口释放；本轮后续仅审计归档。下一版必须针对本次已分段记录的启动/检查成本提出实质机制变化并重新静审冻结，不能再跑 V3 碰运气，不延长原限或删身份核验。即便未来机制通过，也不能自动准入真实 cost，仍需真实 kill/proposal/continuation 恢复与旧 core 的单独绑定。

## 已有接续：独立 Job 截止机制首轮在创建任务前失败，真实成本仍未准入

- **`v3-cost-job-deadline-v2-r1` 已关闭，不重跑、不修改冻结源码。** 新机制将 Job 截止线程与源码审计、进程发现、报告分离，事前独立静审后唯一执行。manifest `95fc3959…` 绑定 9 个来源（含两个运行时可执行文件），7 份文本原件留在 run/sources。首次 normal 场景报告 `Original STOP threshold reached before dispatch`，guardian 自报 +2887.3429 ms，rootCreated/entryResumed 均 false；随后四场景没有运行。
- 本次不能判断 guardian 编译是否已完成，多个源码检查点使用同一个错误且无阶段记录；**不得把失败归因于 Add-Type、CIM 或其它特定步骤**。checker 自己的编译已完成，才会进入独立句柄绑定。没有任何 Node fixture 创建，原子 Job 入组、阻塞强停、监督进程死亡与负例拒绝均没有得到此次执行验证。
- 唯一 case 报告关闭自测 +3350.6607 ms，outer 独立收到关闭事件为 +3428.6945 ms；checker 退出 1，outer 在 +8829.9316 ms 观察到。outer 工具返回记录约 9349.9955 ms/exit1，属于 root 转录的工具观察，不是新增独立 logger。原 6/60 秒上限未改变；整体状态仍为 FAIL，不能把在限内失败关闭写成机制 PASS。
- guardian 的 `exitObservedMs=null`。失败清理在 +3106.7856 ms 尝试终止，记录 `TerminateProcess failed; Win32=0`，没有保留下独立句柄退出证据；错误码还可能被后续 Wait 调用覆盖，不能据此判定原因。后续进程快照只见旧静态 server41680，未停止；这是另一层现场观察，不能补造精确退出时序。
- 独审 `v3-cost-job-deadline-v2-r1-independent-audit.json`（`c7d7efde…`）重核 9 live source/exe、7 原字节副本、3 产品源码、3 条 journal seal/链及关闭事件，确认失败事实与退出证据缺口。checker、normal case、outer 和工具观察分别保存为紧凑收据；原始日志与执行树留本地。所有已审文本为无 BOM 的 LF，归档仍须核 Git blob 与冻结原字节一致。
- **真实 cost 0、16 续局 0、新训练 0、产品改动 0。** 既有 V2 训练/对战与失败优化全部保持关闭，终极仍未解锁。当前 GameEngine `3351258b…`、AIEngine `e4305b1f…`、Search `de2b6837…` 以及 v6-defense 应用包保持。两个已授权会话已收到本轮结果和计算窗口释放；接下来仅静态审计与归档。
- 后续需先解决短启动路径和失败退出取证缺口，再提出独立协议；若采用事先编译产物，必须在原 60 秒套件准备预算中生成并绑定完整身份，明确它是新机制及新测量边界，不能称旧冷启动门通过。原 2/4/5/6 秒窗口不延期、不删身份核验，不执行 V2 同码重试或直接启动真实 cost。
- 结果入口：`v3-cost-job-deadline-v2-r1-result.md`；实际命令与工具来源见 `v3-cost-job-deadline-v2-r1-execution-observation.json`。本轮没有 AI 棋力、浏览器或普遍一秒响应的新通过结论。

## 已有接续：V3 校准真实核心短恢复通过，监督硬截止未通过，真实成本尚未准入

- **本轮实际检查已全部结束，不重跑 r1/r2。** 新增独立 V3 教师校准 core、成本探针壳和监督准入检查，未修改产品。`v3-real-core-short-recovery-v1-r1` 四人数各一例 PASS：12 次真实完整 Medium 选择、8 个不同保存动作，连续执行、从落盘 JSON 恢复及独立原生非 batch 重放一致；完整规则状态、领土缓存与 snapshot 合法集一致，错误 seal/binding 被拒绝。core 762.4907 ms，outer 4778.0051 ms、exit0、已回收。此检查不覆盖真实进程杀死、proposal 或 continuation 恢复，不是棋力/时延验收。
- `v3-cost-synthetic-recovery-v1-r1` 原 80 步合成任务在原 guard 下停于 60 步，整体 FAIL；崩溃恢复及 PAUSE/resume 子项不能组成通过。原记录及 checker 字节保留。唯一修订 r2 只将首任务和三处断言从 80 改为 24，未改 worker、config、outer 或任何时间限制。r2 的 24 步任务、14 个检查及正常 outer 子项完成，但强停 outer **10883.6256 ms > 6000 ms**，整体仍 FAIL。STOP 约在 outer +6.960 s 才创建，最后 RUNNING receipt 约 +9.625 s，没有 worker exit receipt；因此不只是报告写入慢。没有分段计时，不能断言 CIM 或其它特定操作是原因。
- r1/r2 总检查耗时约 16.986/32.591 s，分别记录 9/21 个 PID 全部退出、最终 0 残留。r2 强停后的源码校验未在原限内完成；最终无残留不能抵消截止失败。**真实成本探针 0、草案 16 个续局 0、训练更新 0、产品改动 0；当前 outer 未获准启动真实 cost。** 不进行第三次同机制演练，不提高原 6/60 秒限制，不恢复已关闭任务。
- 协议语义已澄清：根生成与 baseline 用当前完整 Medium，三人 size5 为 `three-player-search-v4-round12`；续局的 `medium-linear` 是旧教师响应策略，不能冒称三人产品 Medium。四轮定义为 `4 × playerCount` 次显式动作（含 PASS，原生 auto-skip 不另计）；教师是 `MultiplayerSearch.MultiplayerMinimaxAI`，固定 nodeBudget1200/depth=min(p+1,6)/pruning，保留完整排名、bound 和 completedDepth。12/24 horizon 从强制候选后计响应步，提前终局单列，不把启发值当胜率。首次真实成本方案仅 p3/size5 一个根、一次 proposal、baseline × medium-linear 最多 24 步，仍未执行。
- 证据：core `682bbaae…`、outer `77d63519…`、synthetic r1 `77e02a4b…`、r2 `97bdeec9…`；独立审计 `v3-calibration-recovery-independent-audit-v1-r1-r2.json` SHA `faef606b…`。独审只核已存 JSON/哈希，真实 core 的 69 来源项和 r2 的 14 实现/27 runtime/196 frozen/31 journal 一致，没有重跑动作。r1/r2 两套各 14 个实现原件保存在本地 `implementation-sources`，不能用当前 r2 checker 冒充 r1。完整边界见 `v3-teacher-calibration-preflight-result-v1.md`。
- 本地应用继续为 `hard-application-build-v6-defense`，模型、预算、终极资格不变。当前源码 GameEngine `3351258b…`、AIEngine `e4305b1f…`、MultiplayerSearch `de2b6837…` 保持。最终现场仅旧静态 server41680，未停止。已有训练/对战/速度方向仍全部保持关闭。
- **下一轮先静态解决截止机制，不能直接运行 cost 或 16 续局。** 将独立截止执行器与可能阻塞的进程发现、源码审计、报告工作解耦，同时保留精确 run/创建时间身份、防重复、原绝对预算与独立清理证明；这是尚未实现/未验证的新方向。先形成有限协议和实现审查，再安排一次新机制恢复门；不能靠延时或删身份核验取得 PASS。
- 本轮为增量代码与证据归档，不是干净检出即可运行的完整版本。14 implementation/27 runtime 去重 39 个来源依赖中，还有既存未跟踪模块及 7 个已跟踪但修改的前置文件；不将共享应用改动混入本轮提交。具体清单见 `v3-teacher-calibration-archive-scope-v1.md`。本地冻结原件保留，后续打包需重新绑定实际字节，不能改旧 hash 适配换行归一化。

## 已有接续：live 几何缓存正确性通过，但三人冷缓存回退，原门拒绝

- **`live-native-edge-geometry-v1-r2` 唯一实际筛查已完整结束，不重跑。** 独立候选仅替换原生两个几何 helper，保留完整合法枚举、非 batch 提交、auto-skip 与完整 snapshot。27 组正确性 PASS，覆盖真实 Controller query 引擎、V3 大盘、Superko/异常、快照隔离、undo/replay/renderer 失败、缓存边界与动态有效坐标。不是浏览器或棋力验收。
- 全部 24 对完整 `probe + playMove` 配对完成：总体 baseline/candidate 中位 **1.207755**、节省中位 **13.01645 ms**，但 **三人 cold 中位 0.894830 / -2.0789 ms** 违反每人数×缓存模式非退步门；其余七格非退步，不能抵消此项。**不接入产品，不挑 4–6 人或 warm 子集采纳，不改门，不重复同码。** 详细八格见 `live-native-edge-geometry-v1-result.md`。
- r1 外层因本机两个 Node 路径拼接而在 Start 前失败，0 syntax/0 cases/0 pairs。原 wrapper 与 r1 收据保留；独立 v2 wrapper 只修可执行路径选择、schema 和控制台投影，原实验 manifest `e1204d92…` 不变。r2 正确性外部 12.868703 秒 exit0、收益外部 6.043214 秒 exit1（原门失败），总外层约 24.059 秒，0 timeout/0 残留/源未变，旧静态 server41680 保留。
- 冻结 candidate `84365a67…`、correctness `2d7ec813…`、benefit `4346e9d8…`、outer `5902bc40…`。真实根领土只在正确性准备一次，四份完整 cache 保存在本地并按 hash 复用；不是省略计分或 V3 新训练。未改应用源码、模型、搜索预算、终极资格或当前 v6-defense bundle。已完成旧训练/两轮棋力/metrics/probe 均未重启。
- 本轮开始时发现其他测试进程，全部等待现场退出后才取得短窗口；三个既有子智能体复用为实现、测试准备和独立审查。结果后的工作限于只读审计、归档和下一方向判断，没有运行新训练/对战。后续需提出不同机制，不能将本次有利子格作为产品通过证据。
- 独立只读结果审计 `live-native-edge-geometry-v1-r2-independent-audit.json` SHA `863fe0c1…` PASS：15/24/29 项来源集、8 raw/4 roots、31 正确性 journal 行和 24 pair 行完整，逐项重算原门拒绝。分项审查不支持把失败归咎于安装（安装仅 0.23–0.69 ms，扣除仍失败）；顺序/JIT/调度影响无法分离，不据此再改容量或换预热策略试门。此方向关闭。
- 下一轮优先推进已有 `v3-teacher-calibration-decision-draft-v1.md` 的**小型成本与可靠运行协议准备**，尚未冻结、未运行，不能直接启动草案的 16 个续局，更不启动训练。关注 V3 原生自然终局与 12/24 启发预测是否一致；教师是 `MultiplayerSearch.MultiplayerMinimaxAI`。新成本、来源、恢复演练和绝对预算先过门，旧 V2 数据与全部完成任务继续保持。异步终局结算仍是独立契约设计，不能混入本次失败优化。

## 当前接续：主线程重复试走筛查未过收益门；新源码应用包已通过 r4 兼容检查

- **`native-commit-probe-v3-v1-r1` 已完整结束，不再执行。** 三个原生 V3 的 4/5/6 人、15 路、128 动作快照，各取冻结枚举中的首个合法动作（不是模型首选），完成 9 对原生 `probe + playMove` 与 `captureReplayState + playMove` 对照。两侧使用真实根领土缓存、每次新建引擎，包含自动跳过和完整快照合法步枚举，9 对结果及规则/显示状态一致。配对节省中位数 **−6.5671 ms**，低于事前 5 ms 门；各人数 −7.4472/−4.8373/−6.5671 ms 也未过非负门。**不改产品提交路径，不以单项 probe 成本替代整体收益，不重测同码。** 这不排除其它动作分布的收益，仅表示该固定筛查未提供实施依据。
- 首次外层预检误将已知静态 server PID 41680 当作竞态计算，语法/诊断均 0 次；原 `r1-outer.json` 保留。精确豁免该 PID 与命令后，唯一真实 `r1-run-outer.json` 记录语法一次、诊断一次，内部 10.0316 秒/实际进程 10.2283 秒，exit 1 为收益门失败、无超时、已回收、0 残留。14 项运行时来源保持，15 行 journal 含 9 对与 6 条进度；独立静态审计通过，见 `native-commit-probe-v3-v1-result.md`。
- 三个固定状态的 probe 中位约 1.83/6.60/6.19 ms，完整基线提交约 230/91/127 ms。根领土计算准备观察约 2.48/2.57/1.66 秒，**属于 Node 冷恢复样本的配对计时外准备，仍计入 20 秒诊断总限；不是浏览器每步耗时或搜索耗时**。完整用户响应还包括提交/快照/渲染；不把 650 ms 搜索返回当成全程一秒。
- 权重会话完成并提交自己的局部防守校准，最终 `AIEngine.js` SHA **`e4305b1fa918482863995cd7c235daf610faa25dfc23e073746ffb27fc508380`**（提交 `20e2755`），详见 `../minimax-defense-20261023/FINAL_CALIBRATION.md`。该修改影响普通 Minimax 的根风险偏好；标准多人 Hard 使用的状态工具未变，不把双人局部结果称为多人棋力提升。它已明确释放计算窗口且不再修改。
- **源码同步已完成限定验收。** 新 `hard-application-build-v6-defense` bundle SHA `bf008c72281a9689c3e30b89920338e13686c558103d78e106cb25d46d71b315`，238050 字节/20 输入，factory 与 OnlineApp 缓存 tag 均为 `20261023-hardbundle5-defense`。相对 v5 仅 AIEngine 输入改变；关联 evidence 仅两处缓存入口改变，root 独核当前 41 项构建引用全部匹配。`hard-dual-rules-node-r4.json` 为 40 配置/18 非零请求/8 终局 PASS；`hard-dual-rules-browser-r4.json` 为原 5 个 size5 真实 Chrome 请求的独立保存证据静审 PASS。浏览器 189.7/690.4/651.5/569.8/560.2 ms 仅观察、`timingClaim:false`，不证明新版大盘棋力/普遍一秒。
- 浏览器 host PID 46316 在原 180 秒内 STOP，约 78.9 秒、exit 0、0 残留；构建和两个 Node 检查也全部退出。旧 v5/r3 包、原失败和冻结协议保持。GameEngine 保持 `3351258b…`，没有修改 Controller/提交路径、搜索参数或模型。已有旧静态 server 41680 不属本轮 worker，未停止。当前没有本轮训练/计时任务，下一轮先核现场再取计算窗口。
- r4 最终紧凑 Node SHA `f38eae7de6c4e68b77ad9098138a301f0d8b39cf1e0e0a8715555f11cacc2721`，browser SHA `1bf2a46b2e3e7d50342a5f92590c206a72fc9baed9670acec7a337c09253ddd5`；结果说明 `hard-defense-bundle-alignment-result-v1.md`。Node 汇总前的 `sourceCount` 数组格式草稿已原样保留，最终为 42，修正没有重跑测试。既有 heartbeat `ai` 已更新到最终结果和下一轮范围，没有新增自动任务。
- 本轮提交 `83e3842` 保存独立诊断脚本、协议、静态分析与紧凑结果共 12 文件；两个冻结 CRLF 外层收据使用精确路径属性保留字节，已核暂存字节与原件一致。共享应用源码与其余任务改动未混入该提交；没有推送或部署。
- 静态备选资料：`hard-ai-action-commit-static-plan-v1.md` 记录为什么不能直接删预检及异常/反馈恢复边界；`hard-rollout-prefix-static-hypothesis-v1.md` 说明 12/24 前缀复用不能解决首根零比较，重复根合法性方向此前已试过；`v3-teacher-calibration-decision-draft-v1.md` 仅是新规则终局校准草案，未执行/未冻结新训练。当前仍需新的 V3 棋力和主要耗时证据。
- 下一轮可先静审将**已接受的精确 geometry helper 用于 live 原生完整提交**的独立小筛查：旧证据只覆盖私有搜索引擎，不能直接套用；保留原生合法枚举、自动跳过和完整快照，补查缓存生命周期、Superko、回放/悔棋和异常恢复。不重开旧 metrics/DeltaEdge/crawl，不预称收益。终局领土异步结算牵涉 `getWinner` 与终局比分同步契约，另立设计，不能只删一次同步调用。棋力草案使用 `MultiplayerSearch.MultiplayerMinimaxAI`，不是普通双人 `AIEngine.MinimaxAI`；双人校准不能代替多人教师资格。

## 已有冻结结果：双规则应用兼容通过，metrics 正确性通过但速度门失败

- **训练及 AI 算法 v3 的 32 局均为 COMPLETE，棋力晋升门为 FAIL。** 这里的 `heuristic-strength-v3` 是算法实验版本，实际使用 `territory-v2`，不是新 `territory-v3` 规则验收。32 局自然终局、2274 合法动作、0 截断，独立原生审计 PASS；U/M=4.5/8 低于 H/M=5.5/8，尽管 U/H=4/8 达标，也不启用终极档。详情见 `heuristic-strength-v3-results-r1.md` 与 `heuristic-strength-v3-native-audit-r1.json`。已完成任务不 resume、不重训、不重跑挑结果。
- **metrics-loop-v1 尚无正确性用例或配对性能结果。** r1 在加载 verifier 时因缺失函数闭合产生 `SyntaxError: Unexpected reserved word`，237.0573 ms、exit 1、已回收；其后仅修复语法，9 个文件的 `metrics-loop-syntax-v1-r1.json` 为 `PASS_SYNTAX_ONLY`。r2 在创建 worker 前被原始 Search 哈希漂移阻止：期望 `e6b9b85a…`，现场 `de2b6837…`，348.2379 ms、exit 1、已回收。两个 outer 收据及原始错误日志保留，不能把语法通过、静审或启动失败算作正确性/提速通过，也不属于用例不等价或性能门失败。
- **默认 V3 的旧包故障已修复，并通过限定的双规则应用验证。** 新 `hardbundle4-rules` 使用 build-v5-rules，bundle SHA `cc9f5b7c7f412c27dcac56ee968219394eed5a85392007b5c749aba020093b38`。`hard-dual-rules-node-r3.json` 记录 40 配置、18 次非零候选请求、8 个原生终局面积/utility 场景 PASS；`hard-dual-rules-browser-r3.json` 独立静审确认 5 个 size5 真实 Worker 请求、68 个冻结/当前源哈希、READY/RESULT 和规则回显，浏览器原报告为 PASS，host 于原 180 秒截止前 STOP、exit 0。r1 源码漂移与 r2 临时 V2-only 路由失败保留。该结果不证明 V3 棋力、大盘或任意设备一秒。
- **独立 metrics V2 首轮正确性 PASS，唯一吞吐门 FAIL，候选不采纳。** 在冻结双规则闭包上，`metrics-loop-v3-fixtures-v2-r1.json` 原生回放 512 动作得到 12 个 V3 快照；`metrics-loop-correctness-v2-r1.json` 通过 75 用例、3166 个完整特征向量、100 次 Hard 比较及 8 个终局比较。`metrics-loop-throughput-v2-r1.json` 完成全部 28 对，但 4–6 人 21 个 ratio 的中位数 **1.03199964 < 1.05**，状态 `REJECTED_BY_PREDECLARED_GATE`。3/4/5/6 人各自中位 ratio 为 0.978786/1.034451/1.045387/1.001982，均通过 `1/1.05` 非退步门；这不能抵消总体门失败。三阶段源保持、worker 退出并回收，外部耗时 2.779/10.843/5.256 秒，exit 0/0/1。详见 `metrics-loop-v2-result.md`，没有选择性采纳或复测。
- **本次规则变化与证据仍分开记录。** V3 为已有闭合区域与全部自有节点/线点的并集计分，开链及出生点也计分；已有模型训练来源和旧 32 局结果仍是 V2。新原生 V3 fixture 是对旧动作的合法重放，不能称 V3 模型生成的数据、V3 新训练或跨规则棋力验证。
- **metrics 循环方向已关闭，本轮计算结束。** 不将候选接入产品，不改旧门、不重跑同码挑结果，不重启已完成训练或失败 GNN 对战。后续进展需要新问题、新算法或新的 V3 数据证据。V1/V2 manifest、派生源码、协议、失败和通过收据均保持；本任务未提交、推送或部署。共享工作区仍含大量未跟踪依赖，不能只提交 metrics 文件并称为可独立运行的代码变更。

以下为历史接续快照，其中“正在运行”“资源已交”等描述仅指记录当时，不代表当前进程状态。

## 历史接续：训练已完成，新排序候选验证中

- **下一项改为等价的单调用 metrics 循环优化，尚未执行正确性或性能。** `policy-enumeration-current-v1-r1.json` 首轮归因PASS、1.032秒（外1.272秒），240完整候选/16特征/状态与exclusive分区一致，进程退出。当前hex after-move metrics为最大单项exclusive18.32%；crawl inclusive29.84%含nodes/rays，不能与子项相加且高频插桩会扰动占比。UI正新增隔离metrics/最小Search与Hard派生，training准备对应正确性和唯一7交替配对，data独立静审。保留所有未知/退赛占位、frontier/reach及16原公式，不跨局面缓存。新小改写的事前门见`multiplayer-metrics-loop-v1-decision.md`：4–6人21配对总体中位ratio≥1.05、每人数中位ratio≥1/1.05；不修改任何旧失败门。所有执行等待明确资源交接。
- **连通签名复用方向已关闭。** `hex-connectivity-signature-potential-v1-r1.json` SHA `c2f5024b9f75c9928289d37fff27bc7e006d9b83a5e91dc230eca8a56c5d6150`：48调用、33唯一、15重复，229完整候选/16特征/状态和重复ordered alive一致。重复helper含必须保留的cleanup，仅占扣除记录开销后的观测枚举约1.425%；不是可实现速度收益，不写缓存变体。内部1.000秒、外1.280秒，exit0/无残留。
- **新v3全部完成，原生审计PASS、原开发棋力门仍FAIL。** 32自然终局、2274合法动作、0截断；E/M=.5/8、H/M=5.5/8、U/M=4.5/8、U/H=4/8。本轮唯一失败项是候选对Medium得分未达到Hard，不能因U/H通过就解锁终极。Hard449决策/4757比较、U230决策/2488比较，均无零完整比较；最大651.459/651.7565ms，范围仅size5。`heuristic-strength-v3-native-audit-r1.json` SHA `4355eb251ae7f2c6ba779c0739d92e08afd5e053627b95143499747e4cb91559`，审计11.969秒/exit0，arena/guard/audit均退出，0监督异常且原截止未改。详见`heuristic-strength-v3-results-r1.md`。v3不得resume/重跑挑结果，不执行新浏览器。资源已交training运行唯一≤30秒连通签名潜力诊断，UI仅保留静态浏览器文件。
- **唯一新32局正在运行。** 新v3恢复首轮23项PASS、42.186秒、8合成局40动作及2注入异常，收据`heuristic-strength-v3-recovery-r1.json` SHA `2d4937c3e3a6a3325fc85dc53a54ec7614cfddf4549221e591b09ec34920f687`，恢复进程全退后才启动真实任务。run `local_artifacts/multiplayer-20261023/heuristic-strength-v3-real-r1`，identity `f668c546defc4ed2c854d43514e7acbe142f292673d6403a96428615eec95e56`；原1800秒截止北京时间 **12:00:41.822**（1792728041822），启动收据`heuristic-strength-v3-launch-r1.json`。root现场读到11/32完成、803动作、attempt2/0异常，尚未完成或独立审计。data保有计算窗口直到完整结果与native audit；不另启动测试。prepare控制台继承了V2_NOT_RUN显示标签，启动收据已解释；sealed schema/algorithm/implementation均为v3，冻结代码不为文案修补。
- **新排序运行时组合首轮已 PASS。** `hard-anchor-gnn-order-runtime-v1-real-r1.json`（SHA `f211d0df436c5ef8a8b678342844dbfc37c5053502f703701337ed482f1fb20a`）：127项、内部15.708秒、含syntax总窗口18.100秒、exit0且对应Node已退出。完整12/24的逐根评分、最终排序与原Hard相同；partial完整比较、GNN过期保留原Hard fallback及96真实排序输入检查通过。新派生额外接收外层absoluteDeadline，将入口校验计入同一650ms；同步推理仍是协作截止检查，不是严格抢占保证。旧Hard/v2源保持。data现拥有唯一计算窗口，先做新v3恢复（180/210秒内外限），PASS后按原32局门与1800秒绝对预算准备并启动唯一新run；目前尚无新棋力结果。UI只静态准备后续浏览器方案，training只静态准备连通BFS复用潜力诊断。
- **安全上界潜力诊断已结束，不实现该剪枝变体。** `hex-linear-upper-bound-potential-v1-r1.json` 首轮 PASS，0.699 秒、229 个原生合法候选的严格上界均覆盖真实分数，进程已退出。在预先知道真实最佳分数的理想条件下，181/181 非攻击可排除，但最昂贵攻击仅 2/48 可排除；这不是实际加速，不能据此宣称一秒内保留大盘棋力。计算资源已交 UI 做新 `hard-anchor-gnn-order-v1` 的一次真实325包组合检查，外限120秒；data静态派生v3 arena、training独立静审。新32局尚未启动。
- **下一算法已批准仅静态实施：`hard-anchor-gnn-order-v1`。** 相对当前Hard保留原medium/v4 fallback、完整linear ranking复用、12/24、leaf/.02/最终base+坐标tie，只让已验selected325 GNN决定根访问次序；共用650ms，GNN超时保留已完成原Hard合法fallback。不是失败v2的单因素根因检验，不保证等同完整650ms Hard最终棋力。UI新增独立runtime/minimal rootOrderResolver，data窄派生新v3 arena，旧v2全部冻结；numerics包复用不重训。当前尚未运行新算法，待组合/恢复/新原32局。现有heartbeat `ai` 已更新，不重复创建。
- data对失败U/H的静态窄读已完成：8局411动作，77个Ultimate决策，无fallback-only；全部至少完成12 horizon，68到24、40到36；28保留GNN点、49改点、9PASS。该统计不建立失败原因。先前读全部2244动作在20秒停止，事实收据保留；新8并发窄读1.204秒完成。training获独占≤30秒，对4/5/6人size15 turn128固定3局做严格分数上界潜力诊断，不改搜索，不先称提速。
- **真实32局已全部完成且原生audit通过，但晋升开发门FAIL。** `heuristic-strength-v2-native-audit-r1.json` SHA `bdad0003c0d3229acb0ee9e4badd06514a823b3c41e2a5349bf50aa411695b5c`：32自然终局/2244合法动作/0截断；E/M 0.5/8、H/M 6.5/8、U/M 6.5/8、U/H 1/8，唯U/H低于0.2375基线；U/H末席4局全0。全部实测秒内：Hard最大656.9254ms、Ultimate652.0321ms，473/215次决策均无零完整比较。arena/audit全退出，原截止保持。详见`heuristic-strength-v2-results-r1.md`。不解锁终极，不启动大盘或browser，不重跑同候选算法挑快。
- 下一步是有依据的改进：data只读失败轨迹的fallback/phase/Pass/席位结构；UI静态比较GNN incumbent与Hard medium incumbent机制，提出保持Hard基线、GNN排序的新算法方案；training静态推导continuation线性argmax的严格安全上界，若可行先做有界剪枝潜力诊断。此前400/32均保持COMPLETE，禁止resume。新浏览器host五个文件只静态保留，未运行。尚未冻结或启动新训练/算法实验。
- 唯一真实32局已运行：`local_artifacts/multiplayer-20261023/heuristic-strength-v2-real-r1`，identity `a5276c9edbbb280b26b9ec9293c26d7b2f4c5d9f660daa5609197d18fcf50447`，原1800秒截止北京时间11:12:36.286（1792725156286）。启动收据`heuristic-strength-v2-launch-r1.json`；root现场29/32自然终局、2110动作、attempt8/0异常。记录暂示easy/M 0.5/8、H/M 6.5/8、U/M 6.5/8、U/H 1/5，未完成且未独立audit，不作最终gate结论。data持独占，结束后执行有界原生audit。
- 实际候选runtime组合首轮133项PASS/13.266秒，`heuristic-runtime-v2-real-r1.json` SHA `637c4c26f8fb926bceb818291e4f1755911221720f5efbdae31628847c08a9ea`，源与输入保持，无重复synthetic。四个Node初始上下文不是浏览器时延验收。新arena恢复首轮23项/42.090秒PASS，8合成局40动作/2预期异常，收据`heuristic-strength-v2-recovery-r1.json` SHA `bb240fc96fa2a31030e5e6a11cb908afbaf7c2bd034f4da0e330caaab7153816`；全部恢复进程退出后才启动真实32局。
- 新候选真实numerics首轮PASS/exit0/reap：`local_artifacts/multiplayer-20261023/heuristic-numerics-scope300-v2-r1`，内145.203秒/外150.938秒，无timeout。96真实Node probes覆盖3–6人×5–15路，合法mask/完整状态/Float32逐字节导出通过；CPU-CUDA最大logits误差1.237e-6、Node1.132e-6。selected325 asset `03ce98c82fdd79d1fe9521d0231ed3c77c6e0dd9841d4a9d7e8e025fbf7906f0`，manifest `c4a93e37b813a170a3d33250e61ec570b293e57fdb6c6c7c3d32705c092e7926`，numerics receipt `ad7489762543eb2229295196d9f46d04e9c9adf99d9d5b2edfdd44d0ca5aa485`。四flags不变，未棋力/晋升。UI接独占≤120秒执行唯一真实runtime组合检查，不重复synthetic整套。
- fit最终guard为COMPLETE_BEFORE_ORIGINAL_DEADLINE且相关进程已退出，总耗时1357.026秒。真实采样240新/120旧/40 SAC。selected325晚局CE从2.199431434降到1.627553646，旧多人CE从1.841747327升到2.285482030，不能称全面能力提升。helper5项/0.078秒PASS，真实CUDA numerics已启动（默认receipt选择，无candidate-step覆盖），训练仍持资源窗口。
- 最新root现场：真实fit checkpoint及supervisor均COMPLETE，400/400更新、16/16候选，worker=null；默认按已冻结validation规则选择step325，未按对战换选。共5 attempts、2 abnormal exits、0无进展，期间段边界timeout后的持久恢复成功，不能称所有段自然退出。训练代理核guard/进程终态后执行helper和真实numerics；尚未数值/棋力验收。
- 唯一真实fit现已启动并有持久进度：`local_artifacts/multiplayer-20261023/heuristic-training-scope300-v2-r1`，typed launch exit0/实际PID ACK；root现场checkpoint为75/400、2个已完成候选、attempt1/0异常/0无进展。training identity `d17dbeae3ef0d59aa4348052761572efc9590e8d811c78b791dbb9f7be91cf6e`，protocol文件SHA `45a64398b8c0db983a627b87121ff8f46d7108c4e4ec5e2fbfe9ed4982a3aa3f`。原绝对截止为2026-10-23 11:59:43.709北京时间（1792727983709），暂停/恢复不延长。进度数字仅此现场快照，后续读checkpoint，禁止重复launch。
- 现有每30分钟heartbeat `ai` 已更新上述run与后续路线，未创建重复任务。numerics fresh8线程完整rehash窄修已静审，fit后先短helper检查，再inner300/outer330真实数值验证；当前计算资源由training独占。
- 完整监督冷启动首轮PASS：`heuristic-supervised-cold-scope300-v2-r1.json`，完整host段119.088秒、1392样本/348批验证16.813秒、monitor134.425秒；1 attempt/0异常/exit0，无残留进程，0真实更新。与两次完整真实cost共同支持400更新配置，不能用纯梯度耗时推算吞吐。
- 已冻结`configs/multiplayer-heuristic-training-v2-scope300.json`：400更新、interval25、300秒段、reserve40、原总截止7200秒；逐更新checkpoint和恢复不延期。预算依据见`heuristic-training-scope300-budget-decision-v1.md`。此条记录为准许prepare/launch，不等于已开始或完成训练。
- 新typed launcher/dispatch首轮scope fixture14项PASS，52合成更新/102.990秒，全部进程退出；旧scope限制保持，正式scope复用权威proof bundle。结果见`heuristic-launch-scope-v2-result.md`，训练绑定期间不再改启动链源码。
- 两次真实完整cost均PASS：cold-baseline99.719秒；25步candidate-cost137.516秒。每步含输入检查与checkpoint中位0.984秒/最大1.468秒；完整候选验证13.734秒。均为成本校准，不能作为真实fit或恢复checkpoint。
- Lazy与新Edge组合正确性首轮147项PASS/13.0秒：118父权重精确argmax、29 canonical完整root resolver；见`lazy-edge-composition-v1-r1.json`。不是新候选权重或heuristic rollout验证。
- UI静态实现`heuristic-v2-lazy-gnn-anytime-v1`实验runtime，data静态审查原32局评估入口；这是新算法，需要独立对战，不能称纯性能等价。终极仍禁用；未提交/推送/部署。

## 最新接续：应用 v2 固定 40 请求通过，训练改用新 300/25 范围

- 新300/25 CUDA范围恢复现已PASS：`heuristic-scope-v2-cuda-r1.json`，12项/52 fixture更新，内部151.266秒、外部162.141秒，exit0/reap；独立supervisor两次attempt，完整状态等价、候选保留与原deadline/job不变。Root复核9个绑定worker源hash全部一致。该52更新是恢复fixture，不计真实fit。训练资源窗口正在做实际cold-baseline cost，随后candidate25步成本及监督零更新冷验。
- 真实loader r5现已完整PASS并exit0/reap：3431样本、129 episodes、5977绑定输入，loader124.313秒，含fresh独立全内容rehash共128.907秒、outer129.797秒，使用新240秒外限。仅为完整性/诊断验收耗时，不作独占benchmark；旧r1–r4失败不覆盖。下一步是新300/25恢复测试及真实成本，不再重跑完整loader。
- UI补验host已STOP、exit0且CIM无进程，资源已交training。第三份补验报告和停止时间超过原900秒窗口约60/75秒，已保留，不能宣称原窗口预算合规。既存补验core回放为115请求、110落子、5取消；最终生命周期关联审计另用明确交接的10秒窗口。固定40请求的自身结论不扩大为整体验收。
- 最终生命周期审计已在2.041秒内exit0：`hard-application-lifecycle-independent-v2-r2.json` 的Human+Hard、暂停继续、在途悔棋取消、同设置重开取消、跨刷新存档恢复五项均PASS，125次状态转移/3页。该补验本轮为四人，不冒充3–6全矩阵重测；完整范围与超窗口事实见`hard-v2-application-v2-result.md`。资源已返training执行新scope恢复。
- `hard-application-browser-independent-v2.json` 已通过：真实 factory、正式 Hard modelId、应用包 `de551f9099…`，28 resident 最大685.5ms，12 cold 最大709.2ms，全部40请求低于1秒，172候选原生合法。大盘4–6人24请求中18次没有完整比较，共10次比较；仍不支持大盘棋力保持或任意设备/局面一秒保证。
- 生命周期补验使用独立 r2 snapshot。首轮观察器对 Vue Proxy 使用 structuredClone 失败，异常来自测试观察器，原件保留；修复后只补交互，不重跑同包已通过的40请求。
- loader并行窄fixture9项PASS，完整5976来源校验已提速到数秒，但真实r4在90.140秒外限仍未完成：最后89.641秒为108/129 episode，sealed JSON累计44.969秒、sample validation32.423秒。此前r3的诊断partial原子写碰撞和所有外限失败保留，运行中不读取partial；没有完整loader PASS。
- 原60秒训练段是自定执行范围，与游戏一秒响应无关；新派生恢复测试实际使用300秒段、candidateInterval=25、52更新，旧core/旧证据保持原60/5范围。新proof bundle先验新实际范围，再把旧core仅作为原范围数值/设备/源码anchor，不能用旧proof直接放行300/25。独立静审发现并修复了自检前落盘可消费PASS的问题；自检磁盘件现在始终SELF_TEST_ONLY，只有全部测试通过后才写最终PASS，正式gate未增加绕过选项。
- 拟正式配置仍为400更新、逐更新checkpoint，总预算最多7200秒；须先通过实际loader、新范围恢复、完整成本及监督零更新冷validation才能冻结并启动。成本包含逐更新输入stat/control和checkpoint，不能只按纯梯度吞吐推算。真实新fit仍0，终极仍禁用，未提交/推送/部署。

## 接续：EdgeGeometry 已接入新应用包，训练 IO 并行修复待验

- 应用v1实际操作独审已通过其限定范围：6份累计报告去重111请求、109正确Controller落子、2取消，覆盖native3–6、Hard+Easy/Medium同Worker、generic四人三角及普通双人。`hard-v2-application-v1-result.md`逐项保留边界：刷新恢复、悔棋、同人数重置中取消、暂停后继续等尚未浏览器覆盖，不能称原方案全门通过。v1服务器已STOP/exit0并核退出。
- 新Restore候选57项正确性PASS，唯一配对整体FAIL（3/4/5/6人比1.204/1.220/1.013/1.089，7/7/4/5胜于各7对）。五、六人未达原门，不接入、不重测或挑人数；`hard-restore-edges-result-v1.md`有独立重算。
- 已选择此前通过的原EdgeGeometry接入：新增`MultiplayerNativeGeometry.js`为接受模块仅改import路径，`MultiplayerSearch.js`增加import/install，Factory与OnlineApp对应版本号更新。精确来源映射及30context原生动作/状态一致性PASS（1.36秒）；首轮测试因隐式/显式起点序列化差异失败，原件保留，仅规范化测试开局。
- 新应用bundle已构建且Node/factory/两套会话PASS：231571字节、20模块，SHA `de551f909904df5923eea4359801ea8573dbe9d90ff920b7f5066d7a4fe23ef5`。v2尚未浏览器计时；扩展观察器准备好但服务器未开，不能沿用v1的700.7ms作为v2结论。
- 串行loader窄fixture r3 7项PASS，但真实r2在原90秒外限结束，88.219秒时仅5504/5976唯一refs，仍未进入episode阶段。重复去除还不足，现改为先完整规范化/heldout物理检查/冲突合并、再8线程以1MiB块完整hash；final独立rehash也为fresh并行读取，不复用加载缓存。串行源与失败均保留；并行fixture/真实r3验收进行中，真实训练cost与fit仍0。
- 数据对live前端的新独审见 `heuristic-assembly-v2-live-frontend-dependencies-v1.md`：5976绑定path无live frontend；仅metadata/path/指定同名物理身份检查，不能当完整内容审计。冻结producer/assembly和输入源均未更改。

## 接续：应用 Hard 包已构建并过固定首次请求门

- 本地应用 bundle 已生成：227745字节、19模块，SHA `d1bf3a99596beea8edea68c66ad819417486eab3337da8ef3fc10ffdf005acea`。factory、实际bundle合同（8组/20 contexts）、原UI会话与新派生会话回归全部通过。
- `hard-application-browser-independent-v1.json` 为实际factory和正式modelId的完整40请求审计PASS：28 resident最大687.1ms、12 cold最大700.7ms，0超秒，174返回候选均经原生合法性复验。源snapshot identity `ad5566368165486e56cb23babc4429df14d3fa128159cc2196e597d2b9fd84e3`。这些是新应用包实测，不沿用旧隔离包收据。
- 仍不能声称大盘棋力保持：本轮4–6人size15的24请求中18次零完整比较，共9次完成比较。实际游戏的3–6人、混合、取消/重开及普通路径正在交互验收；固定请求不是完整产品流程通过。未部署。
- 有界loader诊断25.531秒正常结束：10855次file_hash占17.235秒、10856次resolve占5.469秒、21708次stat占2.0秒。重复map窄修已写，11821引用合并5976原始唯一路径，保留全内容hash、heldout路径/物理别名检查及冲突拒绝；缓存按路径和物理身份限定在单次load。未验证该修复实际速度，不能用重复IO解释全部205秒。下一真实loader验收90秒外限并记录episode读取/样本校验/收尾hash分阶段进度。
- 新 `NativeRestoreEdgesV1.mjs` 直接派生已通过的EdgeGeometry，在同一几何cache中复用恢复线段坐标，合并阻挡与空点读取且保留端点写入顺序。root已静审，57例正确性和唯一固定配对脚本准备完成，尚未运行；不能称优化通过。当前应用包仍使用原MultiplayerSearch，后续才接入通过的精确优化。

## 08:22 接续：真实标签已完成，训练加载瓶颈正在修复

- 真实 v2 producer 已 **COMPLETE**：109 labels、108 fit eligible，继承1659旧cells/93labels，新增213完整cells/16labels/0耗尽；19 attempts、0异常及无进展退出。原截止未改，旧v1仍STOPPED。只读完成审计 `heuristic-v2-producer-completion-readonly-v1.json` PASS，相关producer进程均退出；不要再次恢复已完成生产任务。
- 真实assembly和独立来源/目标审计已通过：129轨迹、3431样本，dataset identity `445388db7ba21aed357f1aff6ceaf046af10decef4aef0bf006f16ad8c87cff9`。stdlib real loader在观察到205秒且未完成后定向终止，原失败收据 `heuristic-real-loader-v2-r1-interrupted.json` 保留；这不是预注册成本测量，没有loader PASS。正在有界定位重复路径解析/文件校验开销。真实cost、受监督冷validation及fit均未启动。
- DeltaEdge首次执行24项正确性PASS，但唯一固定吞吐FAIL：3/4/5/6人配对中位比0.761/1.046/0.993/0.960，2/4/2/3次更快（各7次）。见 `hard-delta-edges-result-v1.md`；不接入、不挑人数或重测挑快。CPU窗口已明确还给training诊断。
- Hard真实应用的factory、资源适配、bundle入口、会话测试及浏览器观测页已经实现并通过语法检查；当前代码引用的应用bundle仍待构建和实际验收，不能据此声称可玩或已发布。UI等待独占窗口。
- 下一顺序：loader有界诊断及窄修；可在静态修复期间交UI构建/浏览器窗口；真实成本与监督冷validation通过后冻结拟合预算。终极仍禁用，未提交/推送/部署。

## 08:00 接续：真实 v2 已运行，单文件首次响应门通过

- 唯一真实run `local_artifacts/multiplayer-20261023/heuristic-distillation-unqualified-v2` 已启动，identity `4eba7ddddb5d018bef02e90490c77210ee2ae396cc61f9ad71f32ef06c96e81d`。新原始总截止为北京时间 **2026-10-23 09:59:12.404**（07:59:12.404启动+7200秒）；恢复或暂停均不延期。prepare30.744秒、typed launch12.293秒均exit0。
- 首批不可变收据 `heuristic-v2-initial-durable-progress-v1.json` 为31新增完整cells/5labels/0耗尽；随后root现场读到45新增cells/6labels、attempt4、0异常/0无进展。1659cells/93labels原样继承，因此该现场快照为99/109 labels，并非109条全部完成；四个旧p4 late失败对应的新执行已完成。不要把旧失败改标成功，两个执行身份分别保留。
- 单文件包 `hard-v2-startup-bundle-browser-independent-v1.json` PASS，SHA `ceceeea12f58c14284ad141bd757aaea51ec65366893426f4981a2229837c86c`。原40首次请求及167原生合法候选通过：28 resident最大699.9ms，12 cold最大698.8ms，无超秒。Node8组/20上下文、Chrome生命周期9项通过；实际Chrome本次handler已就绪，强制早到队列仅由Node受控检查覆盖。服务器/Worker已退出，CPU交data，不重复挑快。
- 冷启动计时仍从创建前到RESULT；算法650ms与候选/12,24深度未改。这解决本固定池的启动瓶颈，但4–6人size15仍21/24零完整比较、仅3 comparisons，未证明大盘棋力。完整结果和应用方案见 `hard-v2-startup-bundle-v1-result.md`、`hard-v2-application-integration-plan-v1.md`。
- root和training静态读审认可实际应用方案，UI继续最小本地实现。新包从当前AIWorker生成，整场混合席位共用稳定Worker；正式modelId、WARMUP/COMPUTE、完整状态/请求身份、取消及Ultimate拒绝保留。先新增文件，改OnlineApp/Runtime前由data确认未绑定当前run。实际路径与新包尚未验收，不能把隔离包通过当已可玩/已发布。
- 新隔离 `NativeDeltaEdgeCleanupV1.mjs` / `MultiplayerDeltaEdgeSearchV1.mjs` 只完成代码及同伴静读：一次native候选枚举内按undo前后归属变化重验脏/新增/旧无效边。准备了45秒有界正确性入口 `verify-hard-delta-edges-v1.mjs`，**尚未执行**，无性能/棋力/接入结论。窄契约不支持任意callback改棋盘或嵌套probe；待当前真实任务释放CPU后再验证，不重复旧crawl失败尝试。
- 已更新原有heartbeat `ai`，继续同一v2run及应用接入，不新增重复任务。真实拟合仍为0，终极仍禁用，无提交/推送/部署。

## 2026-10-23 08时段接续：恢复已通过，真实补缺待浏览器窗口释放

- v2 标签恢复 r5：27 项 PASS，49.152 秒，当前源码哈希与快照一致；快速协作 STOP 竞态已在专用 v2 supervisor 修复。旧通用 supervisor 的 resume 相对截止仍可能重算，原始总截止由不可变预算、worker 和独立 guard 执行，不能混称为通用监督器已修复。
- 实际完整启动 `heuristic-v2-actual-restoration-cost-r2.json`：从 typed launcher spawn 到首个缺失 cell 可准入 11.248 秒，真实 ACK 11.617 秒。完整继承 1659 cells / 93 labels，重核 5235 refs，保留 5 条旧失败；新 cell budget/cell/label 均为 0，原件没有被重标为正式数据任务。未声称文件系统冷缓存或整个AI响应耗时。
- root 对 74 项输入、16 源快照、原始 invocations、终态监督器/guard 及缺口预算做静态独审。`heuristic-v2-budget-decision-r1.json` 明确核准本地新 v2 一次 7200 秒总硬上限，引用原测量，不修改原测量；复核命令 `node web/tools/verify-multiplayer-heuristic-v2-prelaunch.mjs`。初次静态审计因 invocation 字段名不同在写输出前退出，修正为相应 schema 字段后 exit0；未运行模型、标签或测速。原 v1 永久 STOPPED，不延期。
- 冻结正式配置 `web/tools/configs/multiplayer-heuristic-distillation-unqualified-v2.json`，SHA `e39724d9c5a84132cbab595e6d5db3b34c600181cedd38b6c53a9b4f31eda3f0`。109 状态中继承 93 labels，剩余 16；21 已知缺失 cells 加 11 待提议状态，新增上界 373 cells。按历史分层活跃成本与每段完整启动开销保守计划加25%余量约5462秒；全部cell各耗30秒的最坏值超过7200秒，因此不承诺一次全部完成。只有 UI 明确测试/服务器全退后，data才准备并启动唯一新run，届时生成不再延长的绝对截止。
- 训练适配链当前通过 assembly 25项、loader 18项、CUDA entry 9项（95.344秒）、typed launcher 10项（85.481秒），相关测试进程已退出；均为独立合成/恢复验证，不是真实新拟合。真实union到齐后仍需装配/独审、实际成本与受监督0更新冷validation，再拟合和数值/棋力验证。
- 单文件 Hard Worker 采用隔离 `esbuild@0.25.12`，bundle 235458 字节/19内置模块，原输入、import映射和工具哈希已冻结。此前最小依赖版本40请求中28常驻均秒内，但12 cold有2超秒；原失败保留。新bundle开始其唯一首轮 Node合同、Chrome生命周期与原40请求验证；暂未注册本地Runtime，未部署。

## 已核验的当前应用候选

- 当前分支 `codex/ai-improvement-recovery-20261021`。共享工作区存在其他任务改动；本任务未提交、推送或部署。
- 当前本地保持 Simple300、原 Medium、完整阶段 Hard；未验收的 GNN Ultimate 现被正式 Runtime 拒绝，不能再通过旧存档绕过下拉菜单限制。新 `MultiplayerUltimateAdmission.js` 使用空的已验收发布表，在推理前返回明确错误，Worker/应用沿现有暂停保存流程显示中英文提示，保留棋局和选择，不静默换档。`ultimate-admission-integration-r1.json` 与文案修订r2均通过相应短回归：16个UI会话/4次复盘、3–6人四个真实Node Worker均在READY/RESULT前拒绝。没有浏览器交互或发布结论；旧文案不再暗示支持中途换档续局。
- 此前已集成3–6人资源预热、根复验上下文复用、预算后复验调度、按策略加载和两 core import URL 统一。预热收据绑定旧Worker `d27211d1…`、OnlineApp `e31fceeb…`、helper `af0919c6…`；新增资格门后实际应用缓存版本为 `20261023-admission1`，Engine/Search/Model/权重仍不变，Rollout仍 `64535643…`。下述旧性能收据保持其原版本边界，不自动充当最新应用版本性能验收。
- 预热已通过VM15项、真实Node Worker8项及集成字节独审；实际三人/六人size15两局共5次请求、25候选全部合法同Worker预热，最大672.1ms。独立原生重放还核对3个连续请求间的真实落子状态。UI看到回到人类回合并核对三人复盘。见 `multiplayer-warmup-game-v1.json`、`multiplayer-warmup-browser-v1.md`。预热领先7.8–29.8秒，计时不含UI调度/动画；不是即时点击或任意局面的1秒保证。集成后UI16session/4replay、Worker READY6场景也通过。
- 两 core import 隔离版本已经过 VM 32 场景/5 导入故障与真实 Node Worker 17 请求/4 组人数重放、面积及 Superko 对照。已核对生产字节与该候选一致。GameEngine URL 身份 3→2，AIEngine 仍2份；不能称所有重复加载已消除。见 `worker-core-native-v1.json`。
- 当前 Worker 浏览器原topN1冷启动24请求合法完成，但最大1270.4ms仍未过一秒门槛。新topN5 harness按实际请求覆盖四档/12个大盘局面共48请求，返回198个候选全部合法无重复、来源身份一致；4请求超过一秒，最大1519.1ms。见 `browser-core-import-cold-v1.json`、`browser-topn5-cold-v1.json`。主要超时READY之前，但READY接收时间不等于纯加载耗时。常驻topN5的112请求已分5批完成：487候选全部合法无重复、身份一致，中位199.8ms、最大678.6ms，112次全部低于一秒。见 `browser-topn5-resident-v1.json`；50请求使用后备，不能据此称棋力提高。各批结束后Worker均已终止。
- v6 对冻结 v5 调度的 24 项及 4 组故障检查通过；独立 rollout、默认/anytime 阶段与 runtime、隔离和真实 Worker READY 等五组相关回归全部通过。独立静态审查确认改动范围及其余 27 个 snapshot 文件不变；见 `runtime-v6-regressions-v1.json`、`v6-static-independent-review-v1.json`。
- v6 浏览器已完成：普通 112 请求通过，最大 777.7 ms；冷启动 24 请求全部合法完成，但 3 次超秒、最大 1516.3 ms，门槛失败。Hard 普通 22/28 无完整全根阶段、24/28 保留后备；不能称棋力改善。完整边界见 `runtime-v6-notes.md`。
- v4 32 局均自然终局，2,343 动作合法和比分回放通过；**棋力门槛失败**：Easy/Medium 0.5/8，Hard/Medium 3/8，Ultimate/Medium 4/8，Ultimate/Hard 1.833333/8，最后一项低于固定参考 1.9/8。不修改旧门槛。
- v5 普通浏览器 112 请求通过，最大 665.8 ms；大盘新 Worker 24 请求全部完成，但两次超过一秒，最大 1281.9 ms，因此冷启动门槛失败。Hard 最慢 1072.8 ms（READY 201.3 ms，后续 871.5 ms），Ultimate 最慢 1281.9 ms（READY 629.7 ms，后续 652.2 ms）。见 `browser-runtime-v5-r1.json`、`browser-cold-runtime-v5-r1.json`。旧 v4 的超时与重测通过记录均保留，未声明其原因已经解决。
- 独立阶段诊断 `browser-timing-v2-observation-r1.json` 再次观察到启动和搜索内部超时：24 次中 7 次超过一秒，最慢 2236.3 ms。模块加载最长 1553.5 ms；另有 GNN 推理 711/783 ms、Hard 内部 1195.1 ms 的过时。诊断 wrapper 有额外开销，不能代替原 harness，也不能把所有超时归因主线程。见 `browser-timing-v2.md`。
- 实际六人 5 路局完成简单／中等／困难三次落子，刷新后身份和行动方保持，3 步逐次复盘正确；终极仍禁用。见 `browser-ui-v5-six-player-r1.json`，截图在 `local_artifacts/multiplayer-20261023/ui-v5-six-player-replay.png`。
- 证据以 `RESULTS.md`、`runtime-pilot-v4.json`、`runtime-pilot-v4-anytime.json` 及独立审查为准。

## 当前分工和待验工作

### 最新接续：启动缩依赖仍未过冷启动门；新标签任务继续做全量输入成本修复

- Startup v1最小依赖路径：Node 20个真实上下文与Medium参数/身份相同，14项资源和消息生命周期检查通过；真实Chrome 9项通过，早到COMPUTE/WARMUP实际进队列且只派发一次。原40首次请求169候选全部合法，28常驻最大786.8ms，但12 cold仍2超秒（complex-3-128 1450.6ms、terminal-threat-5-15 1590ms），`hard-v2-startup-browser-independent-v1.json=LATENCY_GATE_FAILED`。4–6人15路18/24零完整比较。服务已停/exit0，不接live、不挑快重跑；`hard-v2-startup-v1-result.md`。两慢例单资源响应最长13/14.5ms，主要空档在模块请求间/求值前；不能归为网络下载或精确拆成纯构造。UI准备新单文件bundle并规范模块URL身份，保留650ms/40池/创建前起计时。
- v2实际继承成本r1：1659成功cells（1363旧v1+296trial）、93完整labels、109固定状态、5旧失败；5235输入refs全部重哈希，新计算0。**supervisor spawn→首准入31.927秒**，其中worker10.233秒（context9.904/metadata0.162/runtime状态teacher0.168），未过固定15秒门。它没有经过typed launcher/transport，不能称真实外层启动全链；`heuristic-v2-actual-restoration-cost-r1.json`。
- 新v2专用监督/context改为最多16并发完整文件校验，固定输入与输出顺序，不减少每poll检查，不改共享监督器。r4恢复在22项/lost-ack处失败：worker正常响应STOP并exit0早于poll，监督器先判缺COMPLETE而FATAL；原失败和69.707秒exit1保留，无残留进程。data在新副本修正且加当前marker/attempt/PID/identity限定，并将两层launcher的校验同样并发；fresh r5→cost-r2（含真实typed握手）正在排定执行，尚未启动真实补缺。
- 混合装配r3已25项/19.647秒PASS，增加COMPLETE耗时/score/margin/terminal严格校验及protocolRef单次缓存；loader v2-r1为18项/12.109秒PASS，12.109秒是整个正负例suite，不是单次冷loader。见`heuristic-v2-training-adapter-20261023.md`。CUDA薄入口、launcher、真实数据cost/fit均未执行；真实cost还必须明确监督host扫描与poll竞争是否计入，不能从纯Python计时推整段60秒通过。
- 当前CPU：data r5恢复和成本→training CUDA薄入口；UI只准备bundle。root已完成两项crawl尝试，均未过各自完整性能门，不再跑其整步/浏览器。

### 07:33 接续增量：v2 恢复和混合装配已有合成通过，仍未启动真实补缺

- `heuristic-label-v2-recovery-r2.json` 20项/43.290秒通过且所有fixture进程退出；r1为fixture误用20000ms而不匹配旧冻结2500ms，在0项处拒绝，原件保留。UI只读独审`heuristic-label-v2-recovery-independent-r2.json`核了41个原件及真实监督退出事件，但源已新增preflight路径，r2是历史证据，不能凭它启动当前字节。data准备fresh r3并增加每次invocation原始记录/源码快照，再测真实1363个v1完整cells加296个trial cells的全链恢复成本。
- `heuristic-assembly-fixture-v2-r2.json` 20项/19.974秒通过：42合成样本，旧v3/旧v1原始成功、新v2重算、旧exhausted/incomplete来源、heldout别名、来源/目标伪造拒绝等。r1发现旧config字段访问，已改为按schema读取v2.teacherSettings或旧config，失败保留。这不是实际标签装配或训练。
- 监督器pause/resume自己的deadline有重算，r2观察晚3438ms；原absolute-budget及guard仍不变。独审明确区分监督器内部时间与worker/guard执行的原始总截止，不声称监督器已修好。正式v2须以当前worker/guard复核与r3为准。
- 另一项更小的settled-crawl候选已通过17项/9.056秒及4项触发/缺edge拒绝补例（1.336秒）；完整原生枚举内非攻击可省冗余actor重扫，攻击/证明不成立仍原生。但唯一固定配对总体FAIL：五/六人局部比1.137/1.114、均6/7更快，四人未过门且边际median回退。不凭同一数据事后挑人数接入，未做整步/浏览器；见`hard-settled-crawl-result-v1.md`。它与已弃用probe-crawl依赖表不同。
- CPU交接：data r3→真实恢复成本；UI最小依赖Worker验证与training薄loader/入口恢复准备中，按就绪顺序串行计时。当前真实v2补缺、真实新拟合均未开始，终极仍禁用。现有heartbeat `ai` 已更新当前停止/补缺路线，不会恢复旧v1。

### 07:20 接续增量：两项局部提速通过，浏览器冷启动仍未过门

- EdgeGeometry固定完整候选配对全部通过：四个15路/turn128局面，各1 warmup+7交替配对；3/4/5/6人中位配对比为1.678/1.400/1.199/1.229，均7/7更快，候选和特征完全相同。`hard-edge-policy-throughput-v1.json`及`hard-edge-performance-v1.md`。整步12局面/24决策全合法且<1秒，candidate最大656.252ms；完整比较12对8的增益仅在三人，4–6人九局双方仍零比较，未证明大盘棋力改善。
- Lazy GNN配对一次完成15.552秒，12晚局各7对共84对全部更快，中位旧/新1.4349–3.1721；logits与原prior argmax一致。`lazy-gnn-paired-timing-v1.json`与UI独立文件审计`lazy-gnn-paired-timing-independent-v1.json`；这是模型决策阶段，不包括rollout/Worker启动，不代表全场景1秒。
- Hard V2浏览器r1因隔离shim相对路径错误，三批0 RESULT，失败已保留。只改路径的新r2完成40请求/176原生合法候选、38源首尾一致，但预定一秒门失败：28常驻请求全<1秒，最大983.3ms；12新Worker中initial-6-15=1513ms、terminal-threat-4-15=1593.5ms，READY分别860.9/942.4ms。22/40零完整比较，大盘4–6人20/24零比较。`hard-v2-browser-independent-r2.json`。不接入Hard V2、不重测挑快。UI准备最小依赖Worker，完整创建到RESULT计时保留。
- 新隔离probe-crawl在每次候选枚举内复用未改变格子的扫描依赖。17项/8.858秒正确性通过，覆盖512原生动作、1029候选特征、Superko/异常及42固定工作量比较；但随后唯一固定配对**失败，已弃用**：3/4/5/6人中位配对比0.767/1.038/1.057/1.023，更快次数0/4/4/5（各7对），三人明显回退。只保留隔离源码和失败证据，不再整步/浏览器测试、不集成；范围与未验adapter限制见`hard-probe-crawl-rejected-v1.md`。
- v2补缺执行链及assembly/loader仍在实现。data拥有下一CPU窗口做有界恢复与实际1363旧cells继承成本；未冻结、未启动真实v2任务，真实新拟合仍为0。旧v1保持STOPPED。

### 07:08 接续增量：旧标签任务已停止，新训练尚未启动

- `heuristic-distillation-unqualified-v1` 的固定p4/validation/late四状态（ply96/128/160/192）均出现永久BUDGET_EXHAUSTED，现有非空覆盖门已不可满足。见`heuristic-fixed-bucket-failure-v1.json`；其`maximumFitEligibleStatesUnderThisProtocol=0`仅指该固定桶，不表示其余已完成标签都无效。原30秒预算/标签/检查点均不改写。
- 主代理授权停止已无法满足覆盖的旧实验。data核根目录与identity后于07:06:43.119写STOP；supervisor在07:06:47为STOPPED、worker=null、attempt152/0异常/0无进展；07:06:56命令行核本run已无进程，guard为TERMINAL_SUPERVISOR并退出。完整union/proof没有生成，真实assembly/cost/fit未执行，不把partial当完整。
- 首耗尽的证据显示仅2.406秒是无worker空档；至少25.395秒在本cell求值前的恢复/校验/重建区域，不能把全部耗时称为空档或纯kernel。现有控制把60秒segment预留的30秒同时用于cell内beforeStep，使正常计算也在第30秒YIELD；重复两遍旧记录及旧engine/leaf geometry重建进一步消耗时间。后两段first durable progress观测上界23.731/22.749秒，未证明持续上升。见`heuristic-first-exhaustion-observation-v1.json`和`heuristic-worker-first-progress-observation-v1.json`。
- 07:08已把独占窗口交UI执行冻结Hard V2浏览器40请求及独审，结束停服再由主代理运行EdgeGeometry配对，training运行Lazy配对。V2本地接入仍须原浏览器门通过，且先保留当前Runtime字节供Edge测试。
- data/training开始协作设计显式新v2补缺实验，仅新增文件；旧v1保持失败/STOPPED。原109固定状态、教师、候选、12/24和medium/simple比较不变；完整旧cells/labels原字节引用复用，旧失败/不完整记录永久留存，缺失计算另有新v2身份与绝对预算，不能称旧cell退款或续跑成功。需先对齐逐cell多来源契约、可靠恢复和独立装配验证；当前未冻结/未启动任何新v2任务。不得拿已齐train或早期validation替代缺失桶。

### 06:51 接续增量

- 唯一标签任务现场为新增74/93完整比较、73 eligible/1原PASS omission，另16继承；1264 complete cells、0耗尽。train 69/69已完成，validation推进中，原07:42:41.465截止不变。两次安全暂停观察均已结束为`NO_SAFE_PAUSE`，未写PAUSE；不再尝试暂停，等待自然完成。
- Lazy GNN首选的118项原对照及独审通过；新隔离Lazy root-prior resolver另有29项通过和独审，涵盖小盘完整阶段/固定1500工作量、12大盘完整根准备、浮点边界及过期身份拒绝，共136完整比较。29项大盘部分为0 rollout比较，不是大盘棋力证明。无合法placement的独立PASS补例已通过，保持29项已验源码不变。正式配对计时尚未运行。
- 新`policy-deep-diagnostic-v1.json`为四个size15/turn128局面的细分调用诊断，1.591秒完成；完整候选/特征、调用方及探测引擎状态均与原实现相同。攻击清理、连线恢复、重新连线是主要内部工作，单次枚举调用getLinePoints为2112/6736/6595/5977次。插桩时间有重叠且与标签并行，仅用于定位，不是速度结论。
- 计时窗口顺序已协调：完整标签/producer proof和进程终态 → UI冻结Hard V2浏览器40请求及独审 → 主代理EdgeGeometry配对（需保留当前Runtime字节）→ training Lazy配对/真实loader成本 → 冻结真实训练并启动。UI浏览器过门后先等Edge测试，再最小本地接入；失败不筛选重跑或改预算。真实fit仍为0，终极仍禁用。

### 06:28 接续增量

- 入口 CUDA r2 已通过9项/99.875秒，后台 typed launcher CUDA r2 已通过10项/95.296秒；均exit0且已核相关进程退出。前者包含step5验证中断、step10硬中断后的完整模型/优化器/RNG/采样器、候选指标与资产字节等价。后者使用新任务专用有界启动握手，仍计入原绝对截止和60秒工作段；共享标签器与监督器未改。首次launcher因冷启动10秒握手超时失败的原件保留。仅为恢复fixture通过，真实新拟合仍为0。
- 新隔离 `hard-edge-geometry-v1` 缓存连线端点和坐标key，连通性与占用始终读当前状态，父版本为deferred-root，不叠加此前line/probe-node缓存。正确性r2为17项/10.328秒PASS：512真实动作、12局面1029候选特征、完整Superko、异常复原、live断边、固定工作量42完整比较及终局面积一致。r1因verifier漏用fixture.state在0项处失败；仅修两处fixture构造，候选字节不变。文件独审 `hard-edge-geometry-static-review-v1.json` 核42个source hash及精确派生通过。吞吐/整体决策/浏览器尚未运行，未集成、无加速或棋力结论。
- 该缓存仅支持新建的私有搜索引擎及不变几何；不支持外部更换或原位改写positionKeys。现有guard/测试不代表检测任意几何突变。性能脚本预设四个大盘晚局、双方各一次warmup和七次交替配对；4–6人须各有至少6/7次胜出且中位配对比≥1.10，全部人数中位回退≤5%。保持原候选、12/24步与评分，实际执行须独占窗口。
- 当时标签正常持续推进并观察无在途cell的安全切段，以争取一次计入原截止、最多180秒的测试暂停。不能暂停未完成cell：其30秒绝对期限包含暂停。两轮观察随后均未命中并结束，未暂停；见上方06:51增量。不改变原7200秒截止。

以下为 2026-10-23 06:07 北京时间的详细基线；入口恢复和新隔离优化的较新状态以上方接续增量为准。

1. **真实追加资格已经主动 STOPPED，不再恢复。** 原 v3 48结果/48原生审计完整结束：10自然终局、38截断、10888动作、1456.497秒，26正常分段/0异常；原判定 `FAIL_DEVELOPMENT_TEACHER_QUALIFICATION` 保留。追加run `local_artifacts/multiplayer-20261023/teacher-qualification-append-v1` 的两组四人局在总768步后仍截断，因此all48自然终局门已不可满足，停止剩余运行。累计1527新增动作、14/48结果（10继承、2新自然终局、2再次截断），另437步在途checkpoint原样保留；attempt4、0异常、0完整流程audit，无verification.json。supervisor STOPPED/worker null，guard TERMINAL_SUPERVISOR，已核无本run进程。原3600秒截止 **2026-10-23 06:07:55.686 北京时间（1792706875686）** 未改。`teacher-qualification-append-v1-partial-native-v1.json` 以10.711秒独立重放4条后缀共1090动作，并核继承与在途hash；这只是14/48部分审计，不能解锁旧训练门。
2. **追加恢复已通过。** `teacher-qualification-append-v1-recovery-v3.json` 25项/89.861秒通过：24继承24追加、192新动作、3次预期故障；clean和恢复结果/审计字节一致，11个源首尾一致。前两次fixture构造/成本失败保持原件。UI独审见 `teacher-qualification-append-v1-recovery-v3-independent-audit.json`（SHA `18891587e96236e4028ab640f570e9d397c5b63873d9b592f287bd58bc03d475`），真实父48+48及冻结512/768/3600/60配置匹配。启动证据由对应 `prelaunch-v1.json` 绑定。
3. **Hard v2 已通过小盘开发对照，未集成。** 算法和manifest `8d89b907…` 未改；正确性22项和原18个固定Node决策通过。新增 `hard-strength-v2-native-audit-r1.json` 独立原生重放16局/1212动作，全自然终局、0截断：候选vs Medium为6.5/8，fresh旧Hard在相同八开局/座位vs Medium为3.5/8，配对总差+3；原Hard开发门和新增同开局配对门均PASS。改善来自四人两席与五人尾席，其余相同。候选156次决策最大652.735ms，0超1秒、1820完整比较。此前恢复21项/28.215秒通过；正式supervisor COMPLETE/worker null、0异常、guard在原deadline之前结束。该固定size5开发结果不替代原32局四档晋升门，不代表大盘或统计非劣；4–6人size15九个诊断局面仍零完整比较。隔离真实Worker浏览器验收正在实现，生产源码不动。
4. **重复全根复验优化已验证，仍隔离。** `hard-deferred-root-v1.manifest.json` 在同次完整原生linear排名内部保留返回fallback复验，其余根到实际native playMove时校验完整Superko；不削减根、12/24深度、响应或评分。`hard-deferred-root-correctness-v1.json` 12项通过（固定2000工作量输出/完整比较一致、occupied/Superko非法根拒绝、真实adapter开关和隔离）。新大盘对照24决策全部合法/源保持，候选12次最大654.8932ms；九个4–6人局面的根准备观察值由66.86–169.65ms降为19.60–47.81ms，但仍零完整比较。三人size15使用linear可启用优化；size5/7/9的v4不启用。总比较10对8是单次计时现象，不作棋力或统计收益。独审见 `hard-deferred-root-independent-audit-v1.json`。
5. **训练恢复已通过，新真实拟合仍为0。** append合成装配17项通过；stdlib loader首次5秒超时保留，r3同源码11项通过。CPU恢复r1未在子窗口内到step10，失败保留；仅修verifier诊断和子窗口、总200/240秒不变。CPU r2为11项/134.703秒PASS，CUDA r1为11项/137.360秒PASS，当前Torch2.7.1+cu118/CUDA11.8/RTX4060 Laptop；worker/loader源码保持不变，训练状态bit-identical。`verify-multiplayer-conditional-numerics-v2.py` 全模型/导出/JS parity入口静态就绪，尚未运行。
6. **启动器与新装配边界持续验证。** `conditional-launch-v2-r2.json` 12项PASS，63.722秒、exit0，12 tiny更新；main supervisor COMPLETE、lost-ack STOPPED、worker均空，无相关残留。新unqualified装配r2为15项/13.812秒PASS，loader r2为15项/2.406秒PASS，均不读取heldout。新CUDA typed入口r1实际运行90.375秒、exit1：前5项（包括step10硬中断后model/optimizer/RNG/sampler一致、候选字节保留）通过，但末尾负例错误使用Python seal读取JS audit，未形成完整PASS，失败原件保留。新adapter还需修整轮validation越过60秒工作段的风险：验证前预留时间、批次间control，不依靠累计硬杀恢复；旧BASE与旧合格入口不改。修复后再用fresh r2验证，typed launcher尚未运行。原核心CPU/CUDA恢复证据继续复用，不重复运行。新真实拟合仍为0。
7. **两项精确优化已验证，未证明大盘有效搜索改善。** `policy-cost-diagnostic-v1.json` 将四个size15晚局的主要开销定位到原生试落子与攻击清理。几何缓存仅缓存坐标：`hard-line-geometry-correctness-v1-r2.json` 17项/6.948秒PASS，涵盖512步攻击重放、全候选特征、Superko、固定工作量比较和终局计分；24次大盘决策全部合法，候选最大652.952ms。单次枚举节点索引逐节点读取当前棋盘、finally卸载：`hard-probe-nodes-correctness-v1.json` 21项/7.939秒PASS；24次大盘决策全部合法，候选最大657.213ms。两项均已文件独审（`hard-line-geometry-independent-audit-v1.json`、`hard-probe-nodes-independent-audit-v1.json`）。根准备耗时变化混合，额外完整比较仅在三人；4–6人大盘双方九个位置仍零完整比较。因此均保持隔离，不能宣称关键瓶颈已解决或统计加速。
8. **真实父模型CUDA吞吐代理已完成。** `heuristic-full-model-calibration-v1.json` 使用父权重`34f7129f…`及一份允许的631点train局面：batch2五次更新median0.078秒，batch4重复1392样本/348批validation代理32.906秒，峰值119537152字节（约114MiB）；外层55.907秒、进程CPU44.547秒。Root逐一复核15个输入/源码hash一致。无模型导出、无heldout读取，不是实际validation/拟合或棋力结果。旧validation实际1368样本/44文件，含小盘，不能把这个重复最大盘代理冒充完整数据耗时。并行单核CPU标签任务未观察到新的耗尽、kernel超过15秒或监督异常，因此允许单线程有界恢复正确性检查串行并行于标签；正式性能与棋力计时仍独占。训练草案固定当前造数同源GNN父模型并保留SAC replay，不声称直接复制SAC冠军权重。

v3固定16试标已通过覆盖门：296格、16完整eligible、固定8全部eligible、0超时、570.783秒；所有格均为非终局启发值，不冒充原生终局。原v2覆盖失败、所有失败资格、旧32局四档棋力失败继续保留。旧qualified v2训练入口仍锁定。新 `heuristic-distillation-unqualified-v1` 保留minimax提议与12/24步完整比较，以teacherQualified=false、strengthVerified=false、productionPromoted=false、candidateOnly=true进入候选训练，不读取heldout。恢复r2为22项/63.167秒PASS，真实固定109名单（train85/validation24）与16原字节继承均已独审。

**唯一真实新标签任务已启动并 RUNNING。** 启动收据为 `heuristic-unqualified-launch-v1.json`，run为 `local_artifacts/multiplayer-20261023/heuristic-distillation-unqualified-v1`，protocol identity `d3a4b8333118b852a6b37c57c95e99c2449c2c279eb0b85b31a86b82c5326b55`。原7200秒截止固定为 **2026-10-23 07:42:41.465 北京时间**，worker上限60秒/cell30秒，恢复不退款。06:07:26持久快照为新增34/93完整比较、33 eligible/1 PASS omission、617 completed cells/0 exhausted、另16继承；已核本run命令行与持续落盘进度，仍0监督异常。四人train已完成，五人推进中，尚未观察全部五/六人晚局，吞吐不外推全程。20.701秒最长cell墙时中至少10.959秒来自正常切段无worker空档，kernel5.269秒；已完成cell kernel最大6.741秒。全局耗尽只STOP并保存完成单元，不自动生成完整union；所有109条完整状态覆盖后才写union/proof。继续真实拟合、数值验证、原32局晋升门及独立大盘/浏览器检查之前，终极仍禁用，尚无成熟模型结论。

Hard V2 的真实浏览器入口已准备（`hard-v2-browser-prepared-r1.md`、38冻结资源），未启动服务器或浏览器计时；标签任务释放后优先给UI这一短独占窗口，再接真实训练成本/拟合。新正式Runtime资格门不改变标签冻结资源或已准备浏览器副本。新候选评估应走明确隔离的实验runtime，不能在正式产品入口伪签资格或增加绕过开关。

## 恢复与后续跟进

- 应用内已创建本对话每 30 分钟跟进，automation id `ai`。先核查现有子智能体和真实持久状态，避免重复运行；只在实质进展或新问题时通知。
- 训练、标签和对战均须在启动前完成本任务的恢复验证，使用独立监督与明确 PAUSE/STOP。不可把旧工作流的 PASS 当作新采样器或标签器已通过。
- 已发现通用监督器显式 `--resume` 会重置 deadline；v4 用独立原截止看门确保未延长预算。后续长任务从启动即绑定原始绝对截止，不能在恢复时赠送额外时间。
- 新采集和教师 worker 自身也核对原绝对截止；launcher 恢复先建立截止 guard。校准 v1 因 host 端口被现有 Ollama 占用而零动作失败，保留失败且未动该进程；v2 加启动前端口检查后完成。共享 supervisor 未改。
- 已完成的采集无需 resume。固定采集 24/24 条、5810 动作、137 样本；3 条自然终局、21 条截断。supervisor/guard 已结束，manifest `40830188…`。三次主动暂停分别 174.994/46.674/34.301 秒，计入原 **02:51:19** 截止，未补时间。
- canonical 独立审计现已通过：121.009 秒、1 attempt、0 异常；137 个完整合法集和输入一致，跨全部 accepted 样本无重复，训练/验证/留出为 89/24/24。见 `late-data-v1-canonical.json`、`late-data-v1-complete.json`。
- 教师成本 run `local_artifacts/multiplayer-20261023/fixed-teacher-cost-v1` 已于原截止北京时间02:50:35之前完成，wall190.048秒、6正常分段、0异常；supervisor COMPLETE/worker null，guard及watcher已结束。16单根cells中11完成、5在30秒预算耗尽；四个成本状态仍永久排除拟合。见 `fixed-teacher-cost-v1-summary.json`。不需恢复或延长旧预算。
- 旧v1五个耗尽cell都已完成根+全部12/24续局动作，最后动作耗时0.987–3.314秒，其后原生精确领土计分未完成。p4叶有界profile见 `teacher-leaf-profile-v1.json`。v2依据独立成本结果冻结双horizon及上述预算；不补fallback标签、不把非终局估值称作原生面积。
- teacher-v2修后恢复20项PASS（68.904秒），PAUSE/硬kill后的500ms cell保持原截止，仅1动作并永久耗尽；11秒首proposal及时ACK。独审已核原件、sealed hashes和10个source hashes，见 `fixed-teacher-v2-recovery-v2.json` 与 `teacher-v2-ui-static-review-v2.md`。旧首次恢复及问题记录保留。
- Dense 新独占12对根测量已完整通过，五/六人根准备约快14%，三人回退，暂不合入。条件trainer当前版16项tiny CPU recovery完成，真实入口仍fail-closed，未启动新训练。资格runner v2 19项恢复已通过（39.374秒、48合成单位/96动作/48审计），当前无worker。真实48续局未启动。16个试标只用于资格，不能直接装配训练；资格通过后另冻结覆盖32/64与96+train及validation的全量标签job，两种protocol身份分开绑定。
- 不从已用于选型的竞技对局或浏览器固定局面回灌训练，不把 late 拟合成功视为小盘四／五人弱点已修复。后续候选仍需保留能力回归和独立对战。
