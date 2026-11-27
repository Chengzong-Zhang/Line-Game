# 拓扑棋盘验收门槛

状态：v1 执行基线。通过模块单测不等于已完成可玩产品；每个阶段要同时满足对应集成和用户路径。

| 阶段 | 必须证据 | 不能替代的证据 |
| --- | --- | --- |
| P0 | RULES-DRAFT、EXAMPLES、BOARD-FORMAT、共享 fixtures 的人工交叉核对 | 仅有接口草图 |
| P1 | V0/V1/V2/V3/V8、开局到恢复的本地闭环 | 只创建 GameEngine 或纯模块 |
| P2 | V4，同 seed/参数/版本同定义与 hash，失败预算有错误 | 用全局随机数或只比较画面 |
| P3 | V5/V6/V8，圆柱与莫比乌斯完成对局、保存、重放 | 只在展开图画出接缝 |
| P4 | V5/V6/V7/V8，环面和克莱因瓶的无边界/可定向性/计分反例 | 把平面 donut 当环面实现 |
| P5 | V9/V10/V11/V12，加上实际 Web、Python、微信各自证据 | 静态 JSON、构建通过或 HTTP 200 |

在共享工作区中，主协调者独占 GameEngine.js、Renderer.js、控制器、序列化、Worker、联机和 Git 操作。纯模块作者不得修改它们。每项测试报告需注明输入源码版本；若依赖文件随后被其他包改变，结果必须在冻结集成版本复跑。

当前可复用的基线已由 W0 实测：verify-board-shapes、verify-starting-points、verify-territory-v2、verify-territory-v3、verify-local-game-session、verify-replay-codec 与 verify-ai-control-flow 均通过。此事实只说明旧行为基线可用，不说明任何新棋盘功能已完成。
