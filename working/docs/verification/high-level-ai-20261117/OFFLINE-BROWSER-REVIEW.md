# 断开来源服务后的浏览器证据：独立只读复核

2026-11-18；预览包 v2 对应源码提交 `61d677ba0fbb3c5da195dca33090da7d32ceb119`、内容版本 `c27c2a22518490faaa7cac7e6fcd7f6859fd16fc35c60d30f89c973775a052c6`。本人只读取 raw、计算哈希、检查源码并查看已存截图；没有操作浏览器、运行模型、重新运行测试或独立重放棋谱。

## 可支持的观察

- 总控记录在本机浏览器预缓存后停止自身启动的 `127.0.0.1:8898` HTTP 服务，并报告端口无监听；`preview-v2-server-stop.json` 记录对应进程、命令和停止时间。该 JSON 自身是停止操作收据，不包含端口探测输出；主动停止服务产生的退出状态不能当成应用崩溃。其后总控记录同来源刷新与新标签重开。
- raw 的 `preview-v2-before-reload.json`、`preview-v2-after-offline-reload.json`、`preview-v2-after-cold-tab.json` 字节完全相同，SHA-256 均为 `32d05b99c5b9644d8ad42da678bfc52025baf8595deb7908f4390ccdd13e0b5a`。三个导出均含相同 4 个动作、局面及双方角色标记。结合总控的实际操作记录，支持本次断源后的同来源刷新/新标签恢复了该局面；仅凭文件哈希无法单独证明操作过程。
- `preview-v2-offline-move.json` 在该四步前缀上多两个行动，合计六个；`preview-v2-offline-terminal.json` 保留原四步后接 BLACK、WHITE 两次 skip，记录正常连续跳过终局、WHITE 胜、离散 area BLACK 4 / WHITE 8。终局截图同时展示蓝方 4、红方 8 和红方获胜。总控说明两段之间操作过悔棋，不能把两份六事件记录拼成同一连续棋谱。导出中的 `terminal.verified` 为 `false`；独立 ReplayCodec 复核由另一个审查者进行，在结果返回前不将这份导出称为独立验证通过。
- 停源后两段 `aiTiming=1` 日志分别报告 READY / 应用 / 两次 animation-frame 机会为 **159 / 196 / 208 ms** 与 **108 / 113 / 164 ms**，起点均是 AI 回合 budget，而非人点击时刻。后者对应总控记录的终局 PASS。`fallback:false` 仅说明结果应用层未标记进度/部分搜索回退；规则的立即胜 PASS 和战术覆盖可能决定最终动作，演员元数据标为 GAIL 也不单独证明每步是未经覆盖的模型原始输出。这两次观测不建立复杂局面、手机、完整绘制或所有情况下 10 秒硬上限。
- 截图的终局状态和比分清楚，但同时仍显示“红方回合”和“合法落点 29”，容易让人误以为终局后还能行动。这是有截图依据的低优先级展示问题：可在终局显示最终结果、隐藏或替换当前行动方及合法落点，另以终局/非终局两状态做有界 UI 验证；它不改变本次所见终局比分。

## 离线边界

当前 worker 源码只拦截本 scope、同源、GET 请求；清除查询参数后从已提交缓存返回清单内资源，缺项返回错误，不从网络回退。安装与状态检查校验资源摘要；每次 fetch 并不重新哈希。范围外请求、其他来源或非 GET 不受上述保证。预览清单/worker/`OnlineApp.js` 的文件哈希分别核对为 `1e4a1c0d8b7db1f5cb9cd789593ff987e4b770597bb09ad55b1e09265df1b5a9`、`df213df0b1fcb315b2cea7974cefd5edb8b6d6146eb2ce51f0f429ee9a1a604b`、`f7421992240dbe4c01548e72563e029a910153560e31c20fd750720d3a392b95`，与 v2 构建收据一致；该收据报告 359 项缓存资源和 18 项模型资产检查通过，以上本人只复核三个指定文件哈希，未重跑全量验包。

停止本机来源服务不等于断开整台设备所有网络或证明没有任何外域请求；新标签也不等于完全退出并冷启动浏览器进程。此结果限当次桌面 IAB、该来源与保留的浏览器存储；更换 host、端口或设备不能假定 localStorage 可见。没有 iPhone、Safari/PWA、真实手机离线重启或手机网络断开证据，普通手机局域网 HTTP 也不能假定是支持 service worker 的安全来源。联机、其他模型/棋盘/规则与长期浏览器缓存保留均不在该次实测范围。

## raw 文件摘要

原文件在 `working/tmp/high-level-ai-20261117/browser/`，未纳入本报告或提交原始棋谱/截图。

| 文件 | SHA-256 |
| --- | --- |
| `preview-v2-offline-move.json` | `6930fa5bedb340d9ffc1a3aebae140586998ed41e4fc8ccd8133f081e626d972` |
| `preview-v2-offline-terminal.json` | `187e523ceb4e9929dc4651eaa95c15fd1036f5551e4959d1e2f114fcd1f078d2` |
| `preview-v2-server-stop.json` | `2d551be5e0a11d6f895c128be3751af7f29dcc3cba167797c8745e0d74723f56` |
| `offline-timing-logs.json` | `a2b0d3a3bd5e2c5f7d4c7f4cdb6c7da7a9dfa321621cc3e9316b1975da5c80ab` |
| `offline-terminal.jpg` | `381acdd3ceb5a632c5a88da97d3800ea8e81daf901c1ad3198e8466e1a25fcdb` |

## 五份棋谱重放结果补充

后续收到独立审查者以项目 `ReplayCodec` 和原生 `GameEngine` 重放五份棋谱的通过收据，及总控复跑的 `OFFLINE-BROWSER-REPLAY-VERIFY-v2.json`。当前 verifier SHA-256 为 `64c8e23bed966fc6ef6fc6a51f6fbd4f4c329fd81d4a187b8b74b0d37b873229`，与 v2 收据一致；收据内五份原始文件摘要也与前述只读复核一致。脚本调用 `parseAndValidateReplay`，对三份相同导出及两个不同的六事件分支验证初始规则状态、行动和事件/状态/文档哈希、终局摘要；额外检查角色标签、前四步相同、两个后续分支与原始 `terminal.verified=false`。三个代表性篡改样本被拒绝。源码检查确认 ReplayCodec 按引擎重放并计算对应状态、事件效果和终局摘要，因此可以将先前“独立 ReplayCodec 结果待收到”更新为：**该五份本地导出经独立执行项目现有规则引擎的重放核验通过，终局 WHITE、area 4:8 与导出一致**。这不是第二套独立规则实现、模型决策来源证明、UI 悔棋过程证明或手机验证；本审查没有重复运行脚本。

收据 `sourceCommit` 为运行时 checkout HEAD `61d677ba`；最终 verifier 当时是未跟踪工作树文件，不能误称该脚本已包含在这个提交。收据中的源码 SHA 绑定实际审阅字节。旧无后缀 JSON 绑定的 verifier SHA `df5cba855fb65790e708563644fd4b1f699b1f704337449445d8295b958585e2` 与当前 v2 不同，旧脚本保留在 ignored browser 目录；复现和引用须区分旧收据及 v2 收据。终局回合与合法点文案问题已由总控列入 `CURRENT-PROBLEMS.md` 第 24 项，本轮未改 UI。

## 总控最终字节补记

总控已在输出说明中明确工作字节哈希与执行时 HEAD 的含义。最终脚本 SHA-256 为 `a4bfdb09456b265dff390b12b3cd2a47aba4ab9bc90b97ba0f56755f703897d4`，对应新收据 `OFFLINE-BROWSER-REPLAY-FINAL.json`。总控在最终字节上分别运行新收据输出和默认 stdout 两种入口，均退出 0。原 v1/v2 脚本字节与收据继续保留。此段记录总控后续复验，前述独立审查按其各自指定字节阅读。
