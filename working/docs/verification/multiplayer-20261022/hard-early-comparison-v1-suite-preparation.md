# Hard early comparison V1：完整有限验证的接线与冻结

2026-10-24。本文件记录执行准备；它不是规则、性能或棋力通过收据。

此前已经独立固定的规则、发布、数值和战术预期现接入一个有限入口：
`web/tools/experiments/hard-early-comparison-v1-suite.mjs`。
顺序固定为14规则、46发布控制、18数值控制、5个size6防守单元、7个size8贪心单元，
随后原8个size15状态按AB/BA执行32请求。正确性共90单元，包含4个战术factory请求；
另有13次原生受控单根调用和64次mock控制流调用，不把它们计入32个screen请求。

## 单一执行边界

拟定唯一ID `hard-early-comparison-v1-r1`。新的 `suite-protocol.md` 和 `suite-manifest.json`
替代旧protocol-draft的执行接口描述；全部旧冻结源码、fixture、预期和审查文件保持原字节。
来源清单包含旧96项、旧96清单本身及本轮协议/runner/outer，共100项。
这不是可由clean checkout独立运行的包：部分已绑定前置源码和原始物理快照仍在本地共享树。

新父入口 `run-hard-early-comparison-v1.ps1` 仅接受外部冻结manifest SHA256。
manifest反向绑定父脚本，独审在外部绑定manifest，避免哈希循环。
准备态false的静审不自动授予true态准入；最终可执行字节须再次独立核对。
即使技术许可为true，也必须完成归档冻结与相关任务的fresh计算交接后才能启动。
没有执行收据时不得把许可或归档描述为已运行。

父48秒执行、49.5秒持句柄退出/管道清理、50秒关闭，子另有45秒完整suite上限。
全部来源哈希、派生、导入、正确性、请求、分析和写入都占该总时间；650ms请求预算和所有原收益门不变。
父子分别CreateNew持久claim；子核真实parent PID及manifest hash。
目录、claim、单元、请求或结果已存在即拒绝重试。STOP/PAUSE关闭此短run，没有恢复或重新启动。
只终止父实际持有的子进程对象，不按进程名或发现的PID终止其他工作。

## 实际接线和证据含义

生成文件只能在获准的唯一运行中派生：双方各11个同侧唯一模块、候选原生单根桥接、2个纯synthetic模块，共25文件。
全部记录写后、导入前及结束身份；准备不调用transform来预先生成这些文件。
规则检查接真实候选原生leaf/proof callback；发布/数值保持mock标签；战术checker保留独立胜负预期。
size8真实特征argmax复算不是Runtime内部响应轨迹。旧size9条件推导不额外纳入此次运行。

原8状态只恢复物理配置与完整历史；新规则双方同绑GameEngine `3b70b69c`。
旧计分、赢家、缓存、训练标签和验证资格不继承，旧动作链只核来源而不重放。
每次factory和请求前后核caller深值、引用、描述符、原型及完整序列化，外部原生合法性检查单列。

参考为有发布观测开销的 `[12,24]`；候选为 `[0,12,24]`。
真实raw对象先经完整记录分析器检查，再做严格JSON证据复制。
只给已知PASS的baseScore负无穷显式字符串及JSON pointer编码，其他意外非有限数拒绝。
C0、C12、C24、累计工作、活动层和实际发布packet分别报告，不能把浅层工作抵消深搜退步。
即便全部有限门通过，也不构成整体棋力、浏览器、产品采用或长教师/训练准入。

## 本轮语法检查与静审修正

最终runner为41564B，SHA256 `c238f4efc31c8a9afb5dea1b780cb4f2efc782b452dc9652463700756040f9b6`。
root单独调用 `node --check web/tools/experiments/hard-early-comparison-v1-suite.mjs` 返回exit0、stdout空；
只解析入口自身，未执行其顶层语句、导入模块、调用helper或生成代码。

最终outer为12637B，SHA256 `8f96c2efe8e0bea3eb530223a89e509ac4920f18662dd3498c0fb5b25bc219fd`。
使用绑定的pwsh `System.Management.Automation.Language.Parser::ParseFile` 解析，错误0、工具exit0。
此前12375B/`9619440d`版本也仅解析过；之后修成原49.5秒内有界等待输出管道完成，未执行父脚本。

独审指出并落实：manifest读取期间及启动前再次对固定hash；输出保存异常进入关闭收据；
管道异步完成不能被瞬时检查误判；子claim绑定实际父PID；最终true态需重新独立绑定，不能复用false审查身份。
旧96来源末核仍96/96匹配。精确最终协议、manifest和审查身份以同前缀独立review及Git原字节归档为准。

截至这份准备记录，游戏构造、原生动作、变换/helper/checker调用、生成模块、AI请求及计时均未发生。
后续唯一run若执行，其事实必须写入新的结果与执行观察，不能改写本准备记录为成功。
