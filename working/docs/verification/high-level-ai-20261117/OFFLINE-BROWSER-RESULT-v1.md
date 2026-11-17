# 本机断源对战与恢复验证

2026-11-18，总控通过 IAB 的正常游戏界面操作。候选来源提交为 `61d677ba0fbb3c5da195dca33090da7d32ceb119`，内容版本为 `c27c2a22518490faaa7cac7e6fcd7f6859fd16fc35c60d30f89c973775a052c6`。构建收据保存在 `OFFLINE-PREVIEW-BUILD-v2.md/json`。测试使用独立 localhost 来源、双人三角边长 11、territory-v3、经典起点、黑方真人入口与白方实验 GAIL。

## 已观察的正常路径

1. 原始网页基线通过实验室显式选择 GAIL，真人 PASS 后白方实际落子，并从正常入口导出棋谱。停止独占 8897 服务后，基线重载遇到连接拒绝。IAB 随后阻止其内部错误页展示，保留这一观测范围。
2. 离线预览 v1 安装缓存并显示资源就绪，真人实际落子后 GAIL 回应。其导出和不可变包保留原字节。旧计时对象在浏览器日志中显示为 Object，随后 `61d677ba` 将可选诊断序列化成 JSON，并构建新内容版本 v2。
3. v2 首次安装后自动刷新，并显示“离线资源已就绪（仅限已打包资源）”。恢复 v1 在同一来源保存的两手对局后，真人再落一手、白方回应，正常导出四事件棋谱。
4. 核对独占预览服务的 PID、执行文件、完整命令和创建时间后，停止 PID 44240 的 8898 服务。停止收据位于 ignored browser 目录，原终端 session 20779 随后退出 1，属于测试中的主动停止。端口检查确认没有监听者。
5. 停源后刷新 v2，应用、资源就绪状态、四手局面和玩家身份恢复。再次导出与刷新前逐字节相同。
6. 关闭该页，保持源服务停止，在同一浏览器中新建同 URL 标签页。应用与四手局面恢复，导出仍与原四手棋谱逐字节相同。
7. 从冷开标签页中点击实际合法点，黑方落子且白方回应，导出六事件棋谱。由此验证了停源后的实际 Worker/模型路径能继续行动。
8. 点击悔棋，撤回最近黑方行动及其后白方回应，恢复四手局面，额度由三次减为两次。随后从正常界面执行黑方 PASS，白方 PASS，显示红方获胜、离散 area 蓝 4 红 8，并从正常入口导出六事件终局棋谱。

真人入口由总控操作。此局用于加载、恢复、悔棋、PASS 和结算的功能验证，用户本人参与的盲测仍待进行。实验 GAIL 的档位与准入状态保持现有定义。

## 计时观测

以下数值均从当前应用状态回调入口累计，单位为毫秒。采用后两次 animation frame 只记录后续绘制机会。回调之前的 controller 同步工作及完整延迟领土绘制尚缺单独测量。

| 条件 | scheduled | request-sent | ready | result-applied | two-animation-frames |
| --- | --- | --- | --- | --- | --- |
| v2 停源前实际落子 | 1 | 21 | 114 | 138 | 147 |
| 停源后新标签页实际落子 | 2 | 18 | 159 | 196 | 208 |
| 悔棋后黑 PASS、白胜利 PASS | 1 | 12 | 108 | 113 | 164 |

三次采用日志的 `fallback` 均为 false，该字段只描述采用层回退。立即胜 PASS 与公共战术覆盖仍可能决定具体动作。GAIL 身份由正常棋谱 `extensions.actors.WHITE` 核验。停源后的十条完整计时记录已保存，停源前五条记录取自本次工具返回。各检查点读取到的 console warning/error 为空。

`4e6b69ec` 的十秒绝对截止覆盖状态回调入口之后的持久化、调度、冷加载和自动降级重试。`61d677ba` 使诊断字段可在真实浏览器中复核。已测三次请求远低于十秒，其他局面、系统负载和目标手机仍需测量。

## 可复核工件

原始文件均在 `working/tmp/high-level-ai-20261117/browser/`，保留本地。

| 工件 | 含义 |
| --- | --- |
| `baseline-before-offline-reload.json` | 原始网页的真人 PASS 与 GAIL 回应 |
| `preview-v1-before-reload.json` | v1 真实落子后的两事件棋谱 |
| `preview-v2-before-reload.json` | v2 停源前四事件棋谱 |
| `preview-v2-after-offline-reload.json` | 停源刷新后导出 |
| `preview-v2-after-cold-tab.json` | 停源新建标签页后导出 |
| `preview-v2-offline-move.json` | 停源新标签页中实际新增一对落子 |
| `preview-v2-offline-terminal.json` | 悔棋后由两次 PASS 达到原生终局 |
| `preview-v2-server-stop.json` | 独占预览服务身份和停止时间 |
| `offline-timing-logs.json` | 停源后实际落子及胜利 PASS 的阶段日志 |
| `offline-terminal.jpg` | 终局界面截图 |

四事件恢复工件 SHA-256 均为 `32d05b99c5b9644d8ad42da678bfc52025baf8595deb7908f4390ccdd13e0b5a`。其 canonicalDocumentHash 均为 `sha256:91f1ce33e52f821e74ec74411d5d8ca928faa464ed9f53fd7c3f89933c52d8b7`。独立原生棋谱验证由配套 `OFFLINE-BROWSER-REPLAY-VERIFY` 报告记录，保留导出文件内原有 `terminal.verified=false`。

### 最终脚本复验

独立 Terra 的首版核验已退出 0，原首版脚本保存在 ignored browser 目录的 `verify-offline-browser-replays-v1.mjs`，SHA-256 为 `df5cba855fb65790e708563644fd4b1f699b1f704337449445d8295b958585e2`。原收据保留其对应字节。

总控随后整理脚本为默认输出 stdout，可选参数写入全新 JSON 收据，避免重复核验触碰既有报告。新增 g11、双人、v3、先手、顺序与初始两根断言，中间版 `64c8e23bed966fc6ef6fc6a51f6fbd4f4c329fd81d4a187b8b74b0d37b873229` 及 v2 收据保留。独立反方提出源码提交字段需明确含义，最终脚本说明 SHA-256 标识本次检查的工作字节，sourceCommit 记录执行时 checkout HEAD。最终 LF 脚本 SHA-256 为 `a4bfdb09456b265dff390b12b3cd2a47aba4ab9bc90b97ba0f56755f703897d4`。以下两次最终复验均退出 0，五份原生重放与三个篡改拒绝检查通过。

```powershell
node web/tools/verify-offline-browser-replays-20261118.mjs working/docs/verification/high-level-ai-20261117/OFFLINE-BROWSER-REPLAY-FINAL.json
node web/tools/verify-offline-browser-replays-20261118.mjs
```

独立与总控复验均调用项目本身的公开棋谱解析和原生引擎。规则的另一套独立实现，以及用户本人实际参与的对战验收，继续属于后续证据。

各收据中的 `61d677ba` 是执行时已有运行源码基线。新增核验脚本在本次后续提交纳入版本控制，具体对应字节以各份收据的脚本 SHA-256 为准。

## 仍待验收

本次只停止独占静态资源服务，电脑的其他网络连接保持原设置。新建标签页沿用同一浏览器进程和已安装缓存。整机断网、浏览器进程退出重启、存储被清理、手机安全来源安装、iPhone 18 Pro Max 内存与冷热响应、真实用户盲测和正式棋力均待验证。

资源状态查询会异步重新核验缓存。缓存失效与损坏检测覆盖现有测试中的边界，资源执行前完整性仍有单独适用范围。此候选为本机隔离预览，实际跨端同步和发布仍在后续任务中。
