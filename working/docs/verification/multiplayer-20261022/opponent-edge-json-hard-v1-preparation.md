# 完整 Hard 边 JSON 候选：有界验证准备

状态：**PREPARED_NOT_RUN**。本轮只完成源码绑定、检查器和父进程脚本的静态准备；没有生成游戏模块、运行请求、重放轨迹或创建执行树。它不是 AI 性能结果。

下一项要回答的问题是：在当前 Hard 原有650 ms内，已通过局部枚举筛选的候选能否多完成完整根比较。固定8个既有原生V3 size15局面（3–6人，各turn96/128），每格AB/BA各一对，共16对/32请求。每次使用新原生调用方和原策略，保持[12,24]、.02、全部候选、PASS和v7立即独赢保护。

事前门要求：基线完整比较总数大于0，候选总数严格增加且达到基线1.05倍；各人数完成总数不退步，整体及各人数的零比较请求不增加。单次请求最多1000 ms，整体及各人数候选耗时中位数最多为`1.05 × max(650 ms,基线中位数)`。这是有用工作和响应包络门，不是棋力门或严格速度非退步门。8个格、16个差值及顺序分组全部披露；不挑格或复测。

当前v7闭包10模块加恢复支持AIStateProtocol共11项，逐项与当前产品构建manifest吻合。绑定实际three-player-policy-v1和hex-player-policy-v1 JSON，三人size15不走小盘v4策略。共30个来源包括冻结候选生成器、原生fixture来源、Node/PowerShell、受保护bundle和OnlineApp。

静态核查发现：冻结五模块生成器保留的query串会让直接Node ESM导入出现重复GameEngine实例；完整闭包还会出现重复AIEngine实例。新检查器将两侧所有允许的模块导入统一到无query的同侧basename，与当前产品构建器的模块身份一致，并记录全部导入变换。仅Engine/Search算法内容不同，其余9个生成模块必须字节相同；不调用会覆盖产品的公开构建器，不用历史generated runtime。

调用方保留原生方法及`_isReplayingBatch=false`，保存规则状态、深层内容、引用和descriptor前后核对。双方返回落点由独立基线原生`_evaluateMove`检查，保留Superko；PASS只核原生live-state允许契约，不额外执行PASS/自动枚举。双方完整fallback排序必须相等，完整进度指纹相同才比对全部输出。完整比较不含phase首个anchor；另列最新发布层和anchor-only次数，避免把累计比较数误当当前发布覆盖。

本轮两个语法检查均通过：Node `--check` 和PowerShell `Parser.ParseFile`，都不执行脚本体。独立静审见`opponent-edge-json-hard-v1-static-review.json`；它也不是运行通过证据。

| 冻结文件 | SHA256 |
| --- | --- |
| protocol | `31b7b38d6991c1c504bcdf0401bf071e18b3132941d521ce759c109a41b42f76` |
| manifest | `3663e1dc9a6d347b66010a15a1f7b6e353f6c03c93c4f0ab7ab1648e80a2e5d7` |
| checker | `c672de681f8decaedb89de0123ef17233bc25ba0615e1c51d1fe02063e12b07d` |
| outer | `ef097564c8cc259ae490c61ad0e5e2e0bb1c9095a22a537110bc343d711a3387` |

新短套件独立边界为inner45秒、outer执行48秒、精确句柄回收49.5秒、收据写入及关闭50秒。父脚本从入口计时，保留PID/FILETIME/handle，STOP或PAUSE即关闭不恢复；不得重复已完成请求。收据CreateNew并flush，另存同父时钟的写后观测，不能当成额外独立logger。旧server41680仅按精确身份豁免发现，不停止。旧监督机制时限和所有已关闭实验均未改变；这不是长任务恢复准入。

未来唯一运行标识是`opponent-edge-json-hard-v1-r1`。先核现场、30项绑定和计算窗口；源漂移或已有执行树时拒绝，不改旧expected、不换run碰运气。完整命令见协议末节。本准备轮没有占用计算窗口，不重复向两个授权聊天发送旧结果或“释放”消息。

产品仍v7：bundle238859 bytes / `b9a05c8d0e1a4dd85a5e72141f20ec2d71e3f2e84beee074052d3928243da8c1`。训练、数据、完整Hard性能、棋力、浏览器、发布六项本轮均无新结果。即使未来有限门通过，也不自动接入产品或启动teacher cost/续局/训练；V4e保持未启动。

这是窄范围准备工件，不是完整clean-checkout运行包；仍依赖本地既存fixture与此前未跟踪/共享修改来源。所有正式声明必须以未来唯一运行、退出/关闭和独审证据为准。
