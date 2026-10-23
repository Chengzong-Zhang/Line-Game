# V4 compiled host r1：入口符号调用失败，机制未通过

状态：**FAIL / CLOSED / NO RETRY**。唯一运行已结束，冻结实现及原始失败证据保持不变。
这是合成监督机制检查，不是 AI 数据生成、训练、棋力或浏览器性能检查。

## 本次改变与执行范围

V4 将逐场 PowerShell guardian 入口替换为新的 C# Main，计划在原 60 秒 suite
内一次构建 ConsoleApplication，再由现有 dotnet 启动全新进程。保留 V3 native
core 和 Node fixture 原字节、全部 183 个旧来源，以及原 2/4/5/6 秒逐场期限、
55 秒 outer 回收点和 3 秒 final reserve。没有预热、备用编译器、重试或延期。

新设计及实现经过独立静审后才执行 metadata-only preparer，随后唯一执行 outer。
preparer 的工具耗时 7.6923718 秒属于冻结来源准备，未启动编译或目标宿主；
实际 compiler preparation、构建及检查属于原 60 秒 outer 预算。精确命令、工具返回
和时间来源见 `v3-cost-compiled-host-v4-r1-execution-observation.json`。

manifest `f04b9f8fe604c5112312f35edf5f0a58026a94981faa10b0a8157d7512f8874f`
绑定 379 个来源、174 个编译输入，其中 168 个为 net8 runtime implementation
references，另有 184 个目标运行时目录文件、186 个 bootstrap 文件及 10 份源码原件。
这些 references 不是 SDK reference pack；编译器/observer 为 .NET 10.0.11，目标
guardian 是 .NET 8.0.21，二者身份分别记录。

## 实际结果

检查器在冻结源码第 225 行动态调用入口类型的 `ToDisplayString(format)` 时报告：

```text
Cannot find an overload for "ToDisplayString" and the argument count: "1".
```

这是 PowerShell 调用 Roslyn 符号接口的绑定错误，不是已收集的 C# 编译诊断，
也不是原时间门触发。已建立两棵 SyntaxTree、Compilation 及 168 项实际引用记录；
依控制流，GetEntryPoint 已返回符号并通过部分签名断言。完整限定入口名尚未生成，
持久字段 `entryPoint`、`entryPointSignature`、PE token 和 `emitMethod` 均为 null。

| 项目 | 结果 |
| --- | --- |
| 唯一构建任务 | 1，失败 |
| Emit attempt / actual invocation | 0 / 0 |
| 构建输入 before / after 记录 | 177 / 0 |
| 实际 Compilation references | 168，顺序及身份匹配 |
| DLL / 生成 runtimeconfig / helper load | 0 / 0 / 0 |
| guardian / controlled Node 启动 | 0 / 0 |
| 五场机制用例 | 0 启动，0 通过，全部未运行 |
| 真实 cost / 16 续局 / 新训练 / 产品变化 | 0 / 0 / 0 / 0 |

`diagnostics=[]` 只因尚未进入 Emit 诊断收集，不能解释为源码没有编译问题。
input-after 为空，不能声称完整构建首尾复查完成；另有 outer 来源复查保持一致。
新进程的运行时选择、191 项逐场 bootstrap、2 秒准入、原子 Job、强停、监督者死亡、
active duplicate 和负例表都未得到本次执行覆盖。

构建内部开始/结束 timestamp 的间隔为 3421.2948 ms，不能称成功构建时间或
guardian 启动时间。stdout 仅三个事件：BUILD_PHASE（phase=BUILD_PREPARATION_STARTED）、失败的
BUILD_CLOSED、失败的 SUITE_CLOSED；没有 case journal 或场景关闭事件。

outer 保留的 checker process 身份为 PID 7148 / FILETIME 134372266766062846，
独立观察 exit1 于其 Stopwatch +9549.1528 ms，未强停。BUILD_CLOSED 独立接收
时间为 +9251.2859 ms。最终 OUTER_CLOSED +10924.1561 ms / 工具 exit1 是 root
保存的工具转录，不是新增的独立 outer-exit logger。QPC 与 Stopwatch 数字不混用。
运行后进程快照仅见既有静态 server41680；该快照不替代已保存的精确 checker 退出证据。

## 独立复核与来源

Data 只读独审的 30/30 项一致，审计状态是证据一致，**机制结论仍为 FAIL**。
它重核 379 来源、174 程序集 hash/version/MVID、168 实际引用、184/186 目录与
bootstrap 集、10 个原字节副本、4 对 compact/original 副本及三条 stdout/outer 事件。
UI 另行核对了失败位置和已到达的编译准备边界；未重新运行任何候选代码。

| 紧凑证据 | SHA256 |
| --- | --- |
| `v3-cost-compiled-host-v4-r1-build.json` | `056b53d7010692e6779f0276ca807a7f62021f28f6cb9cba319c18385d17be60` |
| `v3-cost-compiled-host-v4-r1-checker.json` | `5e3be1d4ffcc64a51cc6cb4e11cc91b75bf439f0a09cd4bf933b905d82945318` |
| `v3-cost-compiled-host-v4-r1-outer.json` | `e100594a8fd50b3146b367a1314152355b75d681a699a9edd69d1641e2a43543` |
| `v3-cost-compiled-host-v4-r1-envelope.json` | `be6d987a4591b69a42a6503c3ea5917ceecb1ca8bdeca3da4804f9572d932baa` |
| `v3-cost-compiled-host-v4-r1-execution-observation.json` | `2a561488cb7f67b0475f949d471aaf41659758aab04ba70107851b5dacac0daf` |
| `v3-cost-compiled-host-v4-r1-failure-static-analysis.md` | `3bea65824698b99e5c860d29dd4398297781b9ca5cafabe8c9d8c24a492e361e` |
| `v3-cost-compiled-host-v4-r1-independent-audit.json` | `01187f23254be2e4d3d70faf1c4e855bd5acaf06c9808f90706e0d93d3572a30` |

完整审计见 `v3-cost-compiled-host-v4-r1-independent-audit.json`。原执行树与日志位于
`local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4-r1`，仅留本地；
源码、协议、manifest 和紧凑结果纳入版本管理。冻结文件均保留 LF 原字节，不通过
Git 换行归一化或更新期望 hash 改写旧证据。此归档使用本机既存 runtime，
不是跨机器可独立运行的环境分发包。

## 后续边界

静读实际 Roslyn DLL 元数据已定位显式接口实现与 PowerShell 动态接收者的差别。
最小新修订建议是显式取得 ISymbol 的单参数 MethodInfo，再对已有 ContainingType
符号调用；不重复创建 Compilation、不重复 GetEntryPoint，也不更改任何时限或校验。
建议尚未实现或测试。后续应另建明确版本、复核并重新冻结，旧 r1 保持关闭。

即使未来合成机制通过，真实 kill/proposal/continuation 恢复仍需单独验证，不能
自动准入真实 cost、16 个续局或训练。当前产品仍为 v6-defense；GameEngine
`3351258b…`、AIEngine `e4305b1f…`、Search `de2b6837…` 未变。既有 V2 模型证据
不升级为 V3 棋力；终极仍未获资格，没有新的普遍一秒响应或棋力提升结论。

两已授权协调会话已收到本轮失败与计算窗口释放。没有推送、部署或购买算力。
