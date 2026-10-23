# V4b compiled host r1：入口调用修复，唯一编译因模块名为空失败

状态：**FAIL / CLOSED / NO RETRY**。唯一运行已经结束，冻结实现及失败收据保持原字节。
这是合成监督机制检查，不是 AI 数据生成、训练、棋力或浏览器性能检查。

## 本次修订与执行范围

V4b 仅修复 V4 的 Roslyn 显式接口调用：精确取得 `ISymbol.ToDisplayString`
的单参数 MethodInfo，在已有 ContainingType 符号上调用一次。没有重复创建
Compilation、重复 GetEntryPoint、预热、备用编译器或重试。Main、native core、
Node fixture 和 runtimeconfig 源保持不变。共享互斥仍使用原前缀，防止不同版本
outer 同时拥有同一 run。实现独审在冻结前完成，结论为 NO_REMAINING_MUST_FIX。

新 manifest `696ff637de5caffab152c385f134b3ddbe39fce62063ae254903cecaf7928173`
绑定 386 来源、174 编译输入（含 168 个 net8 implementation references）、184 个
目标目录文件、186 个 bootstrap 文件和 9 份原字节副本。parentRevision 保留 V4 的
379 来源及角色，retainedBaseline 仍为 V3 的 183 来源。编译器/observer 为
.NET 10.0.11，目标 guardian 为 .NET 8.0.21；不是 SDK reference pack。

metadata-only 准备工具耗时 8.6689693 秒，未编译或启动目标宿主。随后唯一执行
outer，全部实际编译准备与构建仍计入原 60 秒预算；原逐场 2/4/5/6 秒、outer
55 秒回收点和 final reserve 3 秒均未改变。精确命令及工具来源见
`v3-cost-compiled-host-v4b-r1-execution-observation.json`。

## 实际结果

接口方法 attempt/actual 均为 1，成功返回 `Lifeline.V3CompiledHostV4.Program`。
记录的方法声明类型为 `Microsoft.CodeAnalysis.ISymbol`，metadata token 为
100669752；error 和 failureStage 均为 null。完整入口及 static int(string[])
签名已持久化，证明本次确实通过了 V4 的失败位置。

随后唯一 Emit 已调用并返回，但编译失败：

```text
error CS7087: Invalid module name: Name cannot be empty.
```

| 项目 | 结果 |
| --- | --- |
| 唯一构建任务 | 1，失败 |
| Emit attempt / actual / completed | 1 / 1 / true |
| Emit succeeded | false |
| 构建输入 before / after 记录 | 177 / 0 |
| 实际 Compilation references | 168 |
| DLL 输出 | 存在，0 字节，无有效程序集 |
| runtimeconfig 输出 / helper load | 0 / 0 |
| guardian / controlled Node 启动 | 0 / 0 |
| 五场机制用例 | 0 启动，0 通过，全部未运行 |
| 真实 cost / 16 续局 / 新训练 / 产品变化 | 0 / 0 / 0 / 0 |

空 DLL 的 SHA256 为 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`。
不能写成“未调用编译”或“没有输出文件”。assemblyLoaded=false，程序集身份和
PE 入口 token 为 null。input-after 为空，不能声称完整构建首尾校验通过；outer
另行记录 sourcesUnchanged=true。构造后编译选项的实际值没有保存，不能把
PowerShell 的 null 转换过程作为本次直接观察到的事实。

build 开始/结束区间为 4248.7354 ms，不是成功构建时间或纯 Emit 时间。
stdout 五个事件依次为 BUILD_PREPARATION_STARTED、BEFORE_UNIQUE_ROSLYN_EMIT、
AFTER_UNIQUE_ROSLYN_EMIT、失败 BUILD_CLOSED、失败 SUITE_CLOSED；前后阶段间隔
同样包含记录等工作，不能称纯 Emit 时间。无 case journal 或场景关闭事件。
运行时启动、逐场 bootstrap、2 秒准入、原子 Job、强停、监督者死亡、重复任务
和负例均未获得本次执行验证。

outer 保留的 checker 身份为 PID 98556 / FILETIME 134372284963063008，
独立观察 exit1 于 Stopwatch +11134.043 ms，无强停。BUILD_CLOSED 和 SUITE_CLOSED
独立接收时间分别为 +10785.4186 / +10847.5076 ms。OUTER_CLOSED +12808.2849 ms
及工具 exit1 是 root 转录，不是独立 outer-exit logger；QPC 与 Stopwatch
时间来源保持区分。后续现场仅见既有静态 server41680，未停止；现场快照不替代
精确 held-process 退出证明。

## 证据与归档

Data 独立只读审计 **35/35 项证据一致**，状态为
PASS_EVIDENCE_AUDIT_REPORTS_MECHANISM_FAILURE；**机制结论仍为 FAIL**。
重核了 386 当前来源、379 父来源及角色、183 retainedBaseline、9 原字节副本、
174 编译程序集身份、168 引用顺序、184/186 runtime/bootstrap 集、5 个原始
stdout 事件及 outer 接收链、4 对 compact/original 副本和退出身份。
UI 另行只读核对本报告的调用次数、输出文件、时间来源与未运行范围，未发现
必要修正。所有复核均未重新执行候选。

| 紧凑证据后缀 | SHA256 |
| --- | --- |
| manifest.json | `696ff637de5caffab152c385f134b3ddbe39fce62063ae254903cecaf7928173` |
| envelope.json | `de530df80756066f4fd3559665946b7a300a44f3e288a81942a8418893aa0ac3` |
| build.json | `32da01e969eafb332cdeb421c642dc916cd9388b17814d075ee272e23ada60ba` |
| checker.json | `271397511688e4129868b03d894f4eafad21c8a9a0aeb7ed4f3d0bf06cd57b50` |
| outer.json | `3f57053800b1d39a658d2e5ed9db1432742ce41f2fe558427b2afd230feb6e40` |
| execution-observation.json | `688bf059f6b3c0c9cb3af282611d079f520a1bf6f85a8e422a80c9f336cb6150` |
| independent-audit.json | `b1f7ac792076bd390d0e74d7c4709e3077b1374e272ee1cb1b8618a392a61daa` |
| failure-static-analysis.md | `45456ff7513a9fc7e77b9f96f451975587a3a50fac202ad4270b9af82fe62c6d` |

原始执行树、stdout/stderr 和空 DLL 保留在
`local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4b-r1`，不纳入 Git。
仅归档本轮源码、协议、实现审查及紧凑收据；不混入共享应用改动，不通过换行
归一化或修改旧期望 hash 改写证据。本地 runtime 仍为外部依赖，不是跨机器运行包。

## 后续边界

静态 PE/IL 分析定位了同一 27 参数构造器的第 3 项 moduleName，经原样保存后
进入 CS7087 空名称验证路径。PowerShell 将传入的 null 转成空字符串是最吻合的
解释，但不是 r1 直接保存的属性观测。keyFile 与 keyContainer 的空值语义不同，
不能顺便修改它们。具体链与边界见同前缀 failure-static-analysis.md。

最小后续建议：在独立新版本的同一次构造器调用中，第 3 参数显式使用冻结
`buildSpec.assemblyFileName`（`guardian-v4.dll`）；唯一 Compilation.Create 前
检查该值及实际 ModuleName，并持久化真实构造后选项，区分 JSON null 与空串。
保留所有计数和身份检查，不新增备用编译或探针。建议尚未实现或测试，不能推断
修复此项后构建一定成功。不运行旧 V4/V4b，不修改冻结代码、不增预算、不删
身份校验、不另换 run 碰运气。
即使将来机制通过，真实 kill/proposal/continuation 恢复仍需单独补齐与绑定，
不能自动准入真实 cost、16 个续局或训练；V1 prepare 继续拒绝这些机制收据。

产品仍为 hard-application-build-v6-defense，bundle `bf008c72…`；GameEngine
`3351258b…`、AIEngine `e4305b1f…`、Search `de2b6837…` 再次核对一致。旧 V2
数据和对战不升级为 V3 证据，终极未解锁，没有新的普遍一秒响应或棋力提升结论。
两已授权协调会话已收到本轮失败及计算窗口释放；没有推送、部署或购买算力。
