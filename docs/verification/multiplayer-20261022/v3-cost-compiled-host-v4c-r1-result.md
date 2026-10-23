# V4c compiled host r1：构建成功，首场宿主拒绝冲突运行配置

状态：**FAIL / CLOSED / NO RETRY**。唯一运行已完整结束，冻结代码与收据不再修改。
本次解决了 V4b 的模块名编译错误，但合成监督机制未通过；真实成本探针、续局、
新训练及产品变化均为 0。不得把成功构建或限内失败关闭写成机制 PASS。

## 修订与冻结范围

V4c 只将同一次 27 参数构造器的第 3 参数显式设置为冻结 `guardian-v4.dll`，
并在唯一 Compilation.Create 前逐属性记录实际编译选项。另四个核心输入
Main/config template/native core/Node fixture 均保持原字节。原 display 修复、
唯一 Compilation/GetEntryPoint/Emit 路径、完整身份检查、跨版本互斥及退出契约保持。

Data 与 UI 的独立静审未发现剩余 must-fix，root 核对差异与现场后执行一次
metadata-only prepare。其工具耗时 7.4717895 秒、exit0，未调用编译或目标宿主。
manifest `12e274e253ae1bf6f71bd0358ac4f293b10cb694d1589ecd42d2b008e79bd865`
实际绑定 393 来源、174 编译输入/168 implementation references、184 target 文件、
186 bootstrap 文件、9 原字节副本；保留 V4b 的 386 来源/角色和 V3 的 183 基线。

随后唯一运行 outer。所有编译准备与实际构建计入原 60 秒 suite；原 STOP/Job/
observer/closure 的 2/4/5/6 秒、outer 55 秒回收点及 3 秒 reserve 均不改。
完整命令和工具返回见 `v3-cost-compiled-host-v4c-r1-execution-observation.json`。

## 构建子项成功

实际构造选项已保存 20 项，stage 为 `before-unique-compilation-create`、error=null。
ModuleName 是 `guardian-v4.dll`；CryptoKeyContainer 为实际空字符串，CryptoKeyFile
和 DelaySign 为实际 null；PublicSign=false、public-key length=0。它们是本轮对象
属性观察，不能倒推或回填旧 V4b 未保存的 ModuleName/参数转换事实。

| 构建项目 | 实际结果 |
| --- | --- |
| display attempt / actual / return | 1 / 1 / true，入口及签名一致 |
| Emit attempt / actual / completed / succeeded | 1 / 1 / true / true |
| 编译诊断 | 空数组 |
| buildSucceeded | true |
| 输入 before / after | 177 / 177 |
| DLL | 77,312 字节，PE entry token 100663297 |
| DLL SHA256 | `28a9d8ad3b885695f2ce1b013595176019624bf49f676c1071b95a0013f00d40` |
| runtimeconfig 输出 | 198 字节，与冻结模板 `fee8ef7f…` 一致 |
| 父检查器 helper load | 成功，父运行时为 .NET 10.0.11，entryInvoked=false |

程序集名为 Lifeline.V3CompiledHostV4，MVID 为
`d76db2ae-9edd-4f9d-bbfd-e56157b9680a`。build 起止 QPC 区间为 4705.3866 ms，
包含准备、编译、校验和加载，不能称纯 Emit 时间或目标宿主启动时间。
父进程 helper load 成功不代表子进程 Main 或目标 .NET 8.0.21 已成功执行。

## 首场失败及退出证据

01-normal 在 case origin 后完成全部 191 项 parent bootstrap：开始 +4.8884 ms、
结束 +559.8897 ms。fresh dotnet 进程已创建，并绑定映像路径、PID 22792 与
创建 FILETIME 134372308107771482；不是“0 宿主进程”。其 stderr 明确报告：

```text
It's invalid to use both `rollForward` and one of `rollForwardOnNoCandidateFx` or `applyPatches` in the same runtime config.
```

实际配置同时包含 `rollForward: Disable` 和 `applyPatches: false`，随后宿主拒绝
配置并退出。打印的 runtimeconfig.dev.json 路径不是该文件存在的证明。没有进入
受控 Node 测试或 managed Main 事件路径；hostIdentityObserved、independentNativeModules
和 reportClosedObservedMs 均为 null。子进程实际 CoreCLR/native module 身份及
目标运行时检查没有完成，不能由模板、计划版本或父 helper 推导为成功。

| 首场项目 | 实际结果 |
| --- | --- |
| dotnet 宿主 | 1 个，身份已绑定 |
| 首次退出观察 | case +697.7979 ms |
| 首个 independent-witness 退出证明 | +702.2105 ms；记录该证明的 journal 行为 +705.8564 ms |
| 最后保存的 independent-witness 退出证明 | +770.4203 ms，exit2147516563，signaled=true，无错误 |
| case journal | 5 行；多次证明属于同一进程，不能算多次启动 |
| fallback / 终止请求 | 未触发 / 空数组 |
| CASE_CLOSED 自报 | +980.9771 ms，FAIL |
| outer 收到 case 关闭，相对 case QPC 重算 | +1003.6935 ms |
| completedCases=1 | 指 1 个失败并关闭的场景，0/5 通过；其余四场未运行 |

case 的 externalCloseAndExitVerified=false 不抹去已有宿主退出证明；它也不是
完整成功用例的证明。原子 Node Job、阻塞强停、host-death 与负例等机制仍未验证。
本次没有触及原 2 秒准入门，也没有 outer 强停，失败原因是配置拒绝。

outer 保留 checker PID 92696 / FILETIME 134372308010079385，独立观察 exit1
于 Stopwatch +13130.199 ms。BUILD_CLOSED 与 SUITE_CLOSED 的 outer 接收时间
分别为 +11571.9887 / +12851.7309 ms。OUTER_CLOSED +14565.2227 ms、工具 exit1
仅是 root 转录，不是独立 outer-exit logger。QPC、Stopwatch、工具 wall time 不混用。
outer sourcesUnchanged=true；最终现场只见旧静态 server41680，保留未停止。

## 复核与保存

Data 独立只读审计 **39/39 项证据一致**，状态为
PASS_EVIDENCE_AUDIT_REPORTS_MECHANISM_FAILURE，机制仍为
FAIL_FIRST_HOST_RUNTIME_CONFIG_BEFORE_MAIN。重核 393 当前来源/386 父来源角色/
183 基线、9 副本、174 程序集身份、168 引用顺序、184/186 target/bootstrap、
177 前后输入、20 实际选项、有效 PE/module/entry、5 行原始 journal 链、
10 stdout/outer 事件、5 组 compact/original 副本与各层退出/时钟。
UI 另行只读复核本结果的边界，无必要修正。Training 完成配置约束静态分析；
这些审查均未重跑候选、加载目标产物或执行额外编译。

| 紧凑证据后缀 | SHA256 |
| --- | --- |
| manifest.json | `12e274e253ae1bf6f71bd0358ac4f293b10cb694d1589ecd42d2b008e79bd865` |
| envelope.json | `4a1cd2993db0c5e0a1bdf92bc1f5a2c9c56ee89f1282703aed3a17d0f41b5807` |
| build.json | `fe01f59455c44cc2de5146ac61cb5b7a1d3d689126f17fa0bb56395ab9511ee8` |
| checker.json | `739e4213183c40e29a6172841f27482c65a6cd693e32557f2e4a3f9586ba1357` |
| normal-case.json | `a929d79d2e29627fc208713909698a78015be42f2dde86af72118eee19f86146` |
| outer.json | `ab61d29b9da599143286b182ed9ee2f50ad2d438ff372aa7b5f45840608707eb` |
| execution-observation.json | `7628386e8aa398a32c255cc4767e0aa0683bad2bc1caa25ffc07eaf1fd676a83` |
| independent-audit.json | `8275673c0fbaa1954764d6560fef917a0f8a9ba5fc50355de18161bde35bd5a9` |
| failure-static-analysis.md | `38e79c982ea4499cbbddcdbeb4202f6deb99f3a11dcfee34da97337f06053d1f` |

全部同前缀为 `v3-cost-compiled-host-v4c-r1-`。compact build/checker/envelope/
normal-case 与原件精确复制；原始执行树、日志、journal 和 DLL 只留在
`local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4c-r1`。版本管理仅纳入
本轮源码、协议、审查及紧凑结果，不混入共享应用改动或改写冻结换行字节。
这仍是绑定本机已有 runtime 的增量归档，不是跨机器可独立运行的分发包。

## 后续边界

只允许依据这次明确的配置诊断准备独立新修订，不重跑 V4c 或修改其输出。
静态分析确认，四字段条件硬编码在现有 preparer/checker；Main 则按 manifest 做
一般对象等价和模板哈希检查，没有独立四字段常量。最小建议是在独立新版本新增
三字段模板，保留 tfm/net8.0、framework/Microsoft.NETCore.App/8.0.21 和
rollForward/Disable，仅移除冲突的 applyPatches，并同步新脚本中的严格三字段
契约与模板来源。保持完整等价/类型/哈希校验，不能把校验删掉或同时接受两种配置。

此建议可保留旧 Main 原字节及固定输出槽 guardian-v4.runtimeconfig.json；模板
源文件名与输出槽是不同约束。精确目标 runtime/CoreLib/native module 检查、
原时限和所有生命周期要求都保留。旧配置原件不能修改。静态兼容不证明下一次
运行成功；尚未创建或运行 V4d。完整分析见同前缀 failure-static-analysis.md，
SHA `38e79c982ea4499cbbddcdbeb4202f6deb99f3a11dcfee34da97337f06053d1f`。

即使未来机制 PASS，仍需补 real kill/proposal/continuation 恢复并单独绑定已有
真实 core，不能自动准入真实 cost、16 续局或训练；V1 prepare 继续拒绝机制收据。
产品继续为 v6-defense，终极未解锁，无新增 AI 棋力或普遍一秒响应结论。
两个已授权会话均已收到本轮失败及窗口释放；没有推送、部署或购买算力。
