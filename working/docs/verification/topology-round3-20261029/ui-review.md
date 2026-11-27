# 拓扑设置第三轮 UI 验证

日期：2026-10-29。工作区 `C:/coding/py/line game`；仅本地 Web 界面及 Node 回归，本报告不代表部署或浏览器验收。

## 实现与边界

原布局中 `TopologySetupPanel` 是 `SetupPanel` 的同级元素，`.utility-grid-board > .topology-setup` 又指定 `grid-row: 1`，导致它漂到设置顶部。现在通过具名 slot 放在棋盘边长控件后、起点和计时项之前；三角形、六边形、拓扑三个选择保留。自定义图与 JSON 面板默认展开。

预设按钮接入 `cone` / `sphere`，尺寸变更保留选中预设；新预设与画布、随机图和手绘共用 5–15 控件。三角锥、圆锥、球面目前采用偶数边段细分，因此偶数点数使用相邻较小奇数点数；选中时界面显示当前选择和实际细分点数。两种尺寸可能对应同一个细分，本轮没有声称 11 档几何均不同。规则侧穷举 5 点单根布局发现：圆锥 4 人存在使每席均有首步的布局，但 5–6 人不存在；球面 4–6 人均不存在。此结论针对每席均有首步，不是说任一席都无步；新本地拓扑局会在独立候选上逐席检测初始合法步，无路则提示玩家增大棋盘、减少人数或调整起点，拒绝提交且保留当前局和存档；不会改用户的自定义根，也不拦截旧局恢复或残局 PASS。

无效候选不会替换已选定义或哈希；尺寸重建失败会回退尺寸及草稿。既有当前局与下一局草稿隔离、随机多根保存于父状态；界面重建不应重抽。简短中英文指南描述同一极点多方向、副本同步、到达停止及下次从实际相邻扇区出发。

旧 `verify-topology-round2-ui.mjs` 的静态断言要求重建前清空哈希，和候选失败保护冲突；已移除该实现细节断言，由新回归实际调用失败候选处理器并核对定义和哈希不变。

## 当前自动化

以下从仓库根目录执行，通过：

- `node web/web前端/tests/verify-topology-round3-opening.mjs`：5 点球面 4 人不可开局时保留当前棋局、存档、根及哈希；5 点 2 人和 9 点 4 人可开；用户更改的自定义根原样提交；错误中英文可见。

- `node web/web前端/tests/verify-topology-round3-ui.mjs`：组件模板顺序与 slot、三个形状、展开选项、七个预设按钮；圆锥和球面在 5–15 每档的选择、编译和变尺寸保留；失败候选保护与模拟组件重建下随机双根稳定。结构断言和 mock Vue 不等价于真实 DOM 或浏览器。
- `node web/web前端/tests/verify-topology-round2-ui.mjs`、`verify-topology-round2-app.mjs`：已有尺寸、起点副本、默认根、编辑器及设置处理。
- `node web/web前端/tests/verify-topology-app-lifecycle-v1.mjs`、`verify-topology-app-persistence-v1.mjs`、`verify-topology-app-ai-result-v1.mjs`、`verify-topology-board-switch-round2.mjs`：恢复、复盘退出、AI 响应隔离和候选保护。并行新射线规则一度造成 `INVALID_LOGIC_PATH` 复盘恢复失败，规则侧修复后本 UI 工作重新运行 persistence 并通过。
- `node web/web前端/tests/verify-topology-guide-v1.mjs`、`verify-guide-content.mjs`、`verify-topology-tutorial-v1.mjs`、`verify-local-player-setup.mjs`：中英文指南、教学和玩家设置相关回归。
- `git diff --check -- web/web前端/OnlineApp.js web/web前端/styles.css web/web前端/GuideContent.js`：无空白错误；Git 对既有行尾报告 LF 转换提示。

## 主任务真实浏览器验收路径

1. 打开棋盘舱，选择“拓扑棋盘”。在同一设置区检查 `[aria-labelledby="grid-size-label"]` 的直接后续设置项为 `.topology-setup-slot`，里面可见曲面预设、生成随机棋盘、自定义地图和 JSON；没有任何计时/悔棋控件插在尺寸与拓扑区之间。再切换三角形、六边形，确认拓扑区隐藏、三个按钮仍可用。
2. 选择圆锥、球面，确认按钮后所选名称/哈希更新，切 5、6、15 并检查 `.topology-preset-effective-size`（6 显示实际 5），检查手绘点阵、随机图和预设分别随尺寸变化；开局并实际落子。适当检查中英切换。
3. 在进行中局修改下一局设置，然后实际 PASS/等待 AI，确认棋盘、回合、分数和存档仍属于当前局。选随机双根后关开设置、切语言，确认根布局与哈希不变；故意输入无效 JSON，确认原选图与正在下的局保留。
4. 新预设落子后刷新恢复、进入复盘第 0 步再退出，确认棋盘 hash、全部起点、行动方、步数、历史及当前局恢复；界面支持时查看极点副本同步和对应 3D。移动端检查滚动与控件可见性。

本工作没有打开浏览器，真实页面渲染、实际 Canvas/3D 和真实双端联机留给主任务验收；本轮没有修改资源版本、提交、推送或部署。

## 存档启动与首次教学

浏览器发现有终局存档仍自动显示首次教学；原因是启动时无条件启用教学并先加载课程，必须点击跳过才恢复。现检测到本地普通或拓扑存档时直接复用完整恢复流程，恢复期间不渲染首次教学；恢复失败保留存档并显示可操作的教学及错误。手动重新打开教学和 `?tutorial=1` 单独教学页仍可用。

`node web/web前端/tests/verify-topology-app-persistence-v1.mjs` 覆盖进行中和终局拓扑保存自动恢复、原始存档不变、手动教学往返、单独教学页、损坏状态恢复失败；`node web/web前端/tests/verify-tutorial-session.mjs` 覆盖普通棋盘首次启动、有效及无效存档、手动教学、回放与联机隔离。以上为 Node/mock Vue，真实浏览器刷新由主任务验收。
