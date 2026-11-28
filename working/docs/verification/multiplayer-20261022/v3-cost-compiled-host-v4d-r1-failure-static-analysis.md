# V4d r1 独立宿主模块观察失败：只读分析

日期：2026-10-23。状态：**FAIL / CLOSED；根因未充分观测，禁止据此改判 PASS。**

本报告只读取既有 V4d r1 文件和冻结源码，并核对原始字节的 SHA-256。没有重新运行 gate、启动 dotnet、枚举任何活进程模块、编译、Emit、执行探针、预热或调度游戏/训练；没有修改冻结脚本、Main、core、fixture、manifest、receipt、source copy 或旧报告。本次唯一新增文件是本报告。

## 1. 直接结论

唯一构建已经成功：`emitInvoked/emitCompleted/emitSucceeded/buildSucceeded=true`，`actualEmitCount=actualEmitInvocations=1`，外层观察到一次构建关闭事件。V4d r1 的首个 normal case 已进入 Main、完成 401/401 源文件校验，并由子进程报告 `.NET 8.0.21` 宿主身份；随后进入 core，发出 READY。

失败点是 checker 的 `Observe-GuardianHost`，准确错误为 `Independent selected native host module observation differs`。该断言核验独立 `Process.Modules` 中某个必需模块的匹配数量和路径。错误本身不能区分零匹配、重复匹配或单项路径不一致；失败时的模块快照、循环索引和时间未保存，因此不能指定哪一个 DLL 出错，也不能断言实际加载了错误版本。

冻结 required 数组和子进程自报数组的三个路径、SHA-256、顺序全部一致。checker 又按模块 basename/path 查找而非按数组下标逐项对比，**数组顺序差异不是本次已记录断言的解释**。这些事实不替代缺失的独立进程模块观察。

子进程 receipt 明确记录 `Await observer post-load ACK_READY: original admission closed`、`observerReadyAck=false`。READY 的观察时间已到原点后 1956.03 ms，距离固定 2000 ms 准入关闭仅 43.97 ms。进程退出与独立枚举存在竞态的解释与现有时间线相容，但枚举开始/结束、失败时刻和实际退出时刻均未记录，**退出竞态尚未被证明是模块断言失败的根因**。

首个 case 以 FAIL 关闭，其余四个 case 未执行。gate 为 `FAIL_MECHANISM`，outer 为 `FAIL_V4D_COMPILED_HOST_OUTER`。没有游戏 dispatch、训练执行、棋力或一秒响应保证，也没有真实成本任务的准入。

## 2. 冻结输入与证据身份

原始目录为 `C:\coding\py\line game\local_artifacts\multiplayer-20261023\v3-cost-compiled-host-v4d-r1`，以下表中路径相对该目录，另有标明的 docs 文件。manifest 实际数量：source union 401、identity roles 401、compiler inputs 174、references 168、target runtime files 184、bootstrap files 186、source copies 9。

| 原始文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `manifest.json` | 420670 | `a965b3852c07c394fedbd3216a4126f1a3f0ceb791aa55ce555924fdaa74d227` |
| `gate-envelope.json` | 301 | `b3c7594006644fc315a798e2850600372f86e56b29081c506f3e0d0284b73d26` |
| `gate-result.json` | 78467 | `b54d698178533e9b7ef070f08e1a6849f759cd3f4f5d29a3eda8955f61535ca8` |
| `build/build-receipt.json` | 241436 | `9e50c37cce6729df4ecafbfa4245692da5c038df508172de7514e34cc952bd88` |
| `build/guardian-v4.dll` | 77312 | `28a9d8ad3b885695f2ce1b013595176019624bf49f676c1071b95a0013f00d40` |
| `build/guardian-v4.runtimeconfig.json` | 171 | `cd3e3492100187a5b4bb8388a7956c257f3f8b4b7bf768ae096a37c075dbf9be` |
| `cases/01-normal/result.json` | 17893 | `23f52e9a899aec66c89f9cbb81e87b1a80b6a3b08ce0014d9ca1d6337a3de58b` |
| `cases/01-normal/journal.ndjson` | 21235 | `9f1f0796781837eafaee31d6bcbac196ee018c81050d2cdd6952ab6ae8d58799` |
| `cases/01-normal/run/guardian.json` | 2434 | `c77fd86e15811a2e0f3bf16e17cee5c458a7d4a7b42ff9391f1885769aed99ec` |
| `cases/01-normal/run/request.json` | 74144 | `784032ca57c6f582ae893cbe5e3a34f18442b9de412c0a39787a2f4c8469b6a7` |
| `cases/01-normal/run/STOP` | 49 | `160972ee1ec933ced00b21f9274bb14d00cb433a5c7f68d9e147c4264cb3d91d` |
| `docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4d-r1-outer.json`（仓库相对路径） | 10719 | `57264192b6613b5f47451b125a17bae12ebf52600e5ad89a8be61320b055a659` |

对以下 9 个 original 及各自 `sources/` copy 的文件 SHA-256 重新只读核对，全部与 manifest 对应项一致。

| 冻结文件 basename | 字节 | SHA-256 |
| --- | ---: | --- |
| `prepare-v3-cost-compiled-host-v4d.ps1` | 18144 | `94591c231c3a030404f0bef22372471256be358b7abd724548d514c06b8c3ca2` |
| `run-v3-cost-compiled-host-gate-v4d.ps1` | 26381 | `9769c3f4305118000fd8e868adef1513976e1ba20e2242e9bfa28df79a75f76d` |
| `verify-v3-cost-compiled-host-v4d.ps1` | 96665 | `342b947a18f83a4d69a24a90bf2d12996573d487518f3d78ef8a9bd89a9356bb` |
| `v3-cost-compiled-host-v4d-protocol.md` | 5354 | `33489ecff1461b3090d4c6fea71cdbc122a517149ebb9cb3baa7a36e4b75531e` |
| `v3-cost-compiled-host-v4d-implementation-static-review.json` | 15715 | `e07af69823de2953674631f1bc8323e08a729847f8587dcc3ff85ad2d45b3350` |
| `v3-cost-job-guardian-v3.cs` | 41278 | `823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97` |
| `v3-cost-job-controlled-entry-v3.mjs` | 3961 | `4b1cb98489ea79d12e69e6c45733f5763f485363da8c95f99e818c1f6972e24a` |
| `v3-cost-compiled-host-v4.cs` | 45490 | `57c5e2a601ecfb8b00b79aace13c0f182234c4153e9c5913ee1158b8e3fe30ce` |
| `v3-cost-compiled-host-v4d.runtimeconfig.json` | 171 | `cd3e3492100187a5b4bb8388a7956c257f3f8b4b7bf768ae096a37c075dbf9be` |

## 3. 路径、哈希、数组顺序分别说明什么

HOST_IDENTITY_OBSERVED 的 `frameworkDescription=.NET 8.0.21`、`runtimeVersion=8.0.21`，`coreLibPath=C:\Program Files\dotnet\shared\Microsoft.NETCore.App\8.0.21\System.Private.CoreLib.dll`。`dotnetPath=C:\Program Files\dotnet\dotnet.exe`；assembly/config 为本次 build 目录中的文件，哈希见上表。`hostSpecSha256=3b5348f8abbb3fce7d597eb65b5106151e979ce88b1f5a2ee3080c3ba3262914`。

| 顺序 | required 路径，同时也是 child 自报路径 | required 与 child 相同的 SHA-256 | child observed |
| ---: | --- | --- | --- |
| 1 | `C:\Program Files\dotnet\host\fxr\8.0.21\hostfxr.dll` | `69e3090ca4433d38b148a1375e66465078814ddadab57858410bee132458ceaa` | true |
| 2 | `C:\Program Files\dotnet\shared\Microsoft.NETCore.App\8.0.21\hostpolicy.dll` | `6d7198628da312bab62b02da73dadccc5a37659c8f0f21e4b9ed4d0e8ea8400d` | true |
| 3 | `C:\Program Files\dotnet\shared\Microsoft.NETCore.App\8.0.21\coreclr.dll` | `558f66ef034a194169137dbcfbbdb6f4c82d4af69fc0da545cc4dbb111e0ded2` | true |

Main 的 `v3-cost-compiled-host-v4.cs:430–441` 遍历 required 数组，以 basename 大小写不敏感匹配自己的 `Process.Modules`，检查规范路径及唯一性，随后把 actual `module.FileName` 和 required identity 的 SHA 写入 child observation。这里的 SHA 绑定已校验/租约保护的文件身份，**不是已加载模块内存的哈希**。

checker 的 `verify-v3-cost-compiled-host-v4d.ps1:571–595` 先检查协议、时钟、manifest/request/token、child 宿主路径、assembly/config/hash、解析环境和 child 模块数量，再 `Refresh()` retained process。在每个 required 模块上，第 588 行按 basename 筛选独立 `Process.Modules`，第 589 行要求数量等于 1 且 `Same-Path` 通过；`Same-Path` 在第 45–46 行规范化绝对路径并按 OrdinalIgnoreCase 比较。下一步第 590–591 行才按完整路径、SHA 和 `observed=true` 查找 child 项。

所以第 589 行错误不表示 child 哈希校验失败，也不表示数组顺序错误。其只说明该次独立数量/路径联合条件为 false。独立枚举返回数组的顺序未保存；无论其是否与 required 顺序一致，当前算法都不依赖它。

checker 仅在全部模块完成后（第 594–595 行）设置 `hostIdentityObserved`、`independentNativeModules` 并写 `independent-compiled-host-observed` journal。最终这两个字段为 null、journal 没有该事件，证明整个独立核验没有完成；**不能据 null 推断循环完全没有成功过某一项**。失败前 `$actual`、`$matches`、当前 `$required` 和枚举时间都没有持久化。

## 4. 原始时间线与退出竞态边界

本 case 的 QPC 原点为 `3672557053513`，频率 `10000000`；epoch 为 `1792759473533`。下表均使用同一 case 原点；outer 时钟单独列在后文。

| 事件 | child ms | observer ms / 其他独立时刻 |
| --- | ---: | ---: |
| Main startup end | 791.2164 | 897.8083 |
| source-hash start | 959.5655 | 978.1083 |
| source-hash end，401/401 | 1631.732 | 1639.5308 |
| identity-roles end | 1810.8021 | 1820.5035 |
| HOST_IDENTITY_OBSERVED | 1849.1235 | 1870.8213 |
| core-entry start | 1856.5403 | 1887.7148 |
| entry-validation end | 1872.2348 | 1902.6256 |
| native-job end | 1873.7159 | 1918.3194 |
| deadline-arm end | 1875.5463 | 1934.9869 |
| READY | 1875.6011 | 1956.03 |
| READY journal row 27 | — | 1956.4307 |
| STOP handler started（child receipt） | 2001.5447 | 未独立观测 |
| TerminateJobObject（child receipt） | 2002.1491 | 未独立观测该次调用 |
| guardian report 的 elapsedBeforeReportWriteMs | 2003.772 | 不是文件关闭或进程退出时刻 |
| 首次 held-handle exitObservedMs | — | 2865.0637 |
| 首次 exit-proof row 的 elapsedMs | — | 2867.5617；journal row 28 为 2868.5835 |
| 最终 exit-proof row 的 elapsedMs | — | 2879.5053；journal row 29 为 2879.6387 |
| case result 写入前 | — | 2936.5102 |
| case 文件关闭后的本地时间 | — | 2953.7966 |

source-hash 子阶段用时 672.1747 ms，其中单文件最大是 `node.exe` 的 217.2154 ms。这只定位了本次冷启动成本的一部分，不能从单次记录推出持续分布或归因于某个系统组件。

checker 第 925–931 行在接收 READY 后先调用 `Observe-GuardianHost`，通过全部验证后才发 ACK_READY。`Receive-Events` 第 636–654 行逐条解析、加入集合、写 journal，再返回供调用者处理。因此 READY 的 observer 时间是收到该行的时刻，不是独立枚举开始时刻，更不是 ACK 时间；仍有队列处理、journal 和函数校验成本。记录没有这些步骤的分段时间。

core 第 215–216 行把准入限制固定在原点后 2000 ms；第 350–356 行发 READY 后等待 ACK，超时即失败，只有成功 ACK 后才调用 BindRoot。此次 `guardian.json` 的 `failurePhase=ready`、`originalFailure/error=Await observer post-load ACK_READY: original admission closed`、`observerReadyAck=false`、`rootCreated=false`、`entryResumed=false`、`resumeAccepted=false`。checker 的模块断言抛错使其没有执行 ACK_READY 调用；child 在固定准入边界结束等待。最终 `members=[]`、`forcedCleanup=[]`、guardian `terminationAttempts=[]`、fallback 未触发，retained independent witness 观察到 PID 79748、creation FILETIME `134372330741514419` 已退出，exitCode 为 1。

目前能确认“没有完成 ACK 且截止边界到达”，但不能判断以下两种先后：独立枚举先出现真正数量/路径差异，随后 child 超时退出；或 checker 处理期间 child 已进入退出过程，独立枚举因此失去完整模块信息。也不能把 2865.0637 ms 当作实际退出时刻：它只给出了已退出的观察上界，不能定位退出在模块枚举之前还是之后。

case 中 `reportClosedObservedMs=null`，事件集合也没有 REPORT_CLOSED。现存 guardian 文件及其写入前时间不补足独立 report-close 时间。它的 `stopWritten=false` 与现存 49 字节 STOP 文件应同时保留：core 第 266 行的背景 writer 写完后才设置该标志，report 是并发状态快照，现有证据没有完成写 STOP 的时刻。不能把这一差异改写成文件损坏或已证实的精确时序。

## 5. 关闭事实与未完成的验证

gate 的 completed case 只有 `01-normal`，FAIL 文件 SHA 与上表相同。checker 在 `Close-Case:837` 因 FAIL 终止整个 suite；stress、host-before-resume、host-after-resume 和 admission-rejections 均没有运行结果。

outer receipt 记录 checker PID 76324、creation FILETIME `134372330643011514`，在 outer 原点后 14900.261 ms 独立观察退出、exitCode=1；`checkerExited=true`、`forcedStop=false`、`sourcesUnchanged=true`。outer 的写报告前时间为 16199.3258 ms。这些是 checker 关闭证据；outer 自己写出的 receipt 不能独立证明 outer 进程自身退出。

本分析不能修复或覆盖 V4d r1 的失败。具体边界保持为：机制验证 FAIL、实际训练未启动、棋力未验证、真实成本校准未完成；即使未来机制验证成功，也仍不自动授权真实成本恢复或训练。

## 6. 后续设计建议（仅静态建议，未实施）

若以后明确开启新版本，首先应在联合断言之前持久化当前 required index/path、独立完整模块快照及 basename 匹配结果，并记录枚举前后基于 retained handle 的存活/退出观察和 QPC 时间；失败路径也应保留此前已完成的模块项。应把数量不符、路径不符、枚举异常及观测时已退出分别记为可区分的证据。

同时需以原始 deadline 为基准审查 READY 前所有验证、日志与观察工作预算。现有单次记录只有约 44 ms 留给收到 READY 后的剩余处理，不能预设该余量足够；将来可以静态评估更早取得独立宿主观察、减少重复处理等方案，但必须保留完整身份绑定、正向 ACK、原始准入边界与冷启动计时。当前证据不支持删掉独立核验、提前无条件 ACK、重置计时、延长冻结窗口、用 child 自报替代独立观察，或仅改数组排序后宣称修复。

## 7. 只读复核命令

下列 PowerShell 只读命令用于重现本报告的冻结源码核对；它不会启动被检查宿主、编译或重跑 gate。工作目录为 `C:\coding\py\line game`。

```powershell
$root = 'local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4d-r1'
$manifest = Get-Content -LiteralPath "$root/manifest.json" -Raw | ConvertFrom-Json -AsHashtable
$manifest.sourceCopies | ForEach-Object {
    $original = (Get-FileHash -LiteralPath $_.original -Algorithm SHA256).Hash.ToLowerInvariant()
    $copy = (Get-FileHash -LiteralPath $_.path -Algorithm SHA256).Hash.ToLowerInvariant()
    [pscustomobject]@{
        original = $_.original
        originalMatchesFrozen = ($original -ceq $_.sha256)
        copyMatchesFrozen = ($copy -ceq $_.sha256)
    }
}
$case = Get-Content -LiteralPath "$root/cases/01-normal/result.json" -Raw | ConvertFrom-Json -AsHashtable
$manifest.hostSpec.requiredNativeModules | ConvertTo-Json -Depth 4
@($case.events | Where-Object { $_.event.event -eq 'HOST_IDENTITY_OBSERVED' })[0].event.nativeModules | ConvertTo-Json -Depth 4
Get-Content -LiteralPath "$root/cases/01-normal/run/guardian.json" -Raw
```
