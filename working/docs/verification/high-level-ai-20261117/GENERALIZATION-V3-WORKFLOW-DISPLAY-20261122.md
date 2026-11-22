# 全流程 display companion：主循环与两批终评

## 范围与检查

新增独立 companion `working/tools/hold-native-generalization-workflow-display-v3-20261122.ps1`，绑定本次窗口和原 11-23 00:30 截止，使用独立 mutex 和 `workflow-display-guard-status.json`；原 display guard、原 awake guard、主循环代码及其冻结来源未改。主循环 `COMPLETE` 不是释放条件，等待两批 `final-transfer-v2-20261122/batch-a`、`batch-b` 的间隙保持请求；当两批各自监督器状态 `COMPLETE`、其 progress 状态为 `COMPLETE` 且 worker 身份匹配，并且主循环和其监督器都 `COMPLETE` 时才按全部评测完成释放。

主循环/活动子阶段及两批评测的 STOP、PAUSE 和失败终态均会释放；master `ALLOW-SLEEP` 或授权截止也会释放。终评尚未准备时，不将其视为完成；没有任务完成或停止信号时最多持有到原截止。它不阻止主动关机、睡眠或合盖。辅助只读判断脚本每 5 秒检查 sealed 状态、身份和标记；不可读或校验失败时释放。计划任务的已存在脚本与之前收据保留，此收据记录新版本。

- `node web/tools/verify-generalization-display-workflow-v1.mjs`：退出 0，21 个纯合成判断通过；包括主循环完成但终评未完成、两批完成、父子及两批 STOP/PAUSE、FATAL/RETRY、身份和密封状态异常。
- 新 PowerShell companion 原有截止 / ALLOW-SLEEP `-SelfTest`：3 项通过。登录 wrapper 接受条件的纯合成测试 7 项通过；STOP fixture 阻止新守卫且不清标记。
- 没有执行实际登录、系统睡眠或真实终评演练；合成测试不证明任意 Windows 情况均可避免 Modern Standby。

## 实际启动与后续终态

16:09:58 新 companion PID 19180 隐藏启动，display、system、execution PowerSetRequest 与线程 DISPLAY+SYSTEM 请求均返回成功，旧 display guard PID 42568 当时仍存活；没有主动停止旧进程。此前的电源列表读取仍受管理员权限限制，API 返回值不能保证持续防止待机。

随后 data 阶段自然完成 24 个结果，589 units；进入 fit 后，fit 记录 `Python rejected run: ValueError: Search decision identity mismatch`，监督器状态 FATAL，fit 进度 101 units。新旧两个 display guard 均于 16:43:56 依据 `CHILD_FATAL` 自行释放，四项清除 API 均报告成功；这符合失败终态释放设计，**不表示训练或后续评测完成**。原 system/execution awake guard 状态仍为 ACTIVE、并不请求屏幕。这里不重启任务、不更改证据，也不将 Python 错误直接归因于检查点损坏。

## 登录任务

既有任务 `LIFELINE-NativeGeneralizationV3-1795329000000-LoginResume` 已更新并读回 Ready、AtLogOn、Interactive/Limited，四个顺序动作在原三动作中插入新 workflow display 登录 wrapper，位于原 system awake 长驻动作之前；结束边界仍为 11-23 00:30，不使用 `--resume`。新 wrapper 只接受 guard 确认的 RUNNING+活监督器，或经过 guard 检查且父 supervisor 和 cycle 均 COMPLETE 的状态，再检查两批评测及停止标记；不把 FATAL、RETRY、停止或截止泛化为正常完成。当前 FATAL 不会被此入口复活。四动作只是登记与只读回验，没有触发真实登录。

来源 SHA-256：

- 只读决策 `working/tools/check-native-generalization-workflow-v1.mjs`：`6d7d03a486f569f32d5448bdb37a66c8630b1a66c44398db9165c1c53e2b8305`。
- 新 companion：`484e5ca50a6b460ba61b4963c5e86740ee7e7bdf2cc628630832b823709e927d`。
- 新登录 wrapper：`f7d07ee797719df5229f7ae8f86e228599ef6bb36a32183ffd4bee4d107a7924`。
- 纯合成测试：`2bca40b567bf5dd7fff07e3b49cb9fbe8ca5fb3abc10647f802da399e75aa3b9`。
