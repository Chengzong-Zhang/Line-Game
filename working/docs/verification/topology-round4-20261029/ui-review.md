# 第四轮：拓扑设置与排行榜界面

## 行为和范围

- 手绘轮廓与新增轮廓合并为“画轮廓”一个工具。闭合后再次点击即可开始下一轮，即使存在粘边；删除末轮廓也不再因粘边锁死。按原边的端点定位仍在新边界上的接缝，保留其对应方向；失去边界的接缝逐对移除，并在界面列出编号。候选定义在选用前编译，失败不替换已选棋盘；编辑草稿不修改已存在的对象。
- 新手绘棋盘选择 `simple-rays-v3`，新随机棋盘选择 `random-board-v3`，已有定义和旧生成器版本保持显式版本。路径规则由 paths_round4 负责。
- 曲面预设、已选来源、帮助、编辑反馈与教程按当前语言显示；切换语言清除旧语言的临时反馈。3D 预览由 `TopologySurfacePreview` 在快照或语言改变时调用 `surface.update(snapshot, { language })`，曲面组件本身由 territory_round4 负责。
- AI 实际 Worker 路由经 `TopologyAIAdapter` 校验棋盘身份和合法动作，再调用 `TopologySearchAI.searchTopologyMoves` 的预算约束 Max-n；双人时零和，叶估值以正式离散面积与最强对手之差为主，节点数作次要项。Worker 当前最大请求深度为 2；预算可能中断导致部分搜索或合法动作回退，故不声称棋力评级。

## 榜单证据与接口

历史聊天 `01a17792-39c2-7ec2-8a95-0f8ddc11b939` 的成果最初针对微信小游戏；独立微信树实现 v3 保守评分。跨平台独立树 `local_artifacts/all-platform-sync-20261026/web/web后端/wechat_online.py` 提供 `/api/wechat/ladder/{ai|human}`，使用共享服务身份，返回 `entries`、`me`、`total` 和 `hasMore`。该树有共享 Web 身份桥；当前主树没有其 `SharedRoomClient`、`CrossPlatformNetwork` 或 `wechat_online.py`。

联机舱加入 AI 榜和联机榜入口。`SharedLadder.js` 只在 `globalThis.LIFELINE_SHARED_LADDER` 显式启用且 `getSharedSession()` 返回共享服务专用 `{token}` 时，向固定同源相对路径读取，禁用重定向；不会把现有 Web 登录凭据自动转发。区分未配置、未登录、服务无法读取、空榜与真实数据。当前主树没有该身份桥，默认显示未配置；这不是已接入真实账户，也没有将 Web 本地或拓扑对局计入榜单。后续需由可信的共享会话桥提供会话，并完成双方身份与服务联调；不能把旧 Web token 直接当共享 token。

## 本轮命令结果

- `node web/web前端/tests/verify-topology-round4-ui.mjs`：PASS，验证有效粘边后增加内轮廓、保留接缝、删除轮廓、破坏接缝时准确报告、不可变草稿，以及榜单各状态、固定路径和返回数据校验。
- `node web/web前端/tests/verify-board-editor-v1.mjs`、`verify-topology-graphic-editor-v1.mjs`、`verify-topology-round2-complex.mjs`、`verify-topology-round2-ui.mjs`：PASS。
- `node web/web前端/tests/verify-guide-content.mjs`、`node --check web/web前端/OnlineApp.js`：PASS。
- `node web/web前端/tests/verify-topology-round3-ui.mjs`：并行修改中的一次运行因 `OnlineAppState.js` 未定义 `protectionRule` 失败；主任务修复后重跑 PASS。上述 Node/mock 不代表实际浏览器或共享线上服务验收，浏览器由主任务执行。
