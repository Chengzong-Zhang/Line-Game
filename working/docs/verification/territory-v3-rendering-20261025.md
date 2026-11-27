# territory-v3 离散领土渲染同步说明（2026-10-25）

## 契约

正式规则保持 `area_i=|F_i|+|B_i|`。令 `R_i=F_i∪B_i`，其中 `F_i` 是己方节点/线点，`B_i` 是与棋盘外界隔绝且不含敌方元素的空腔并集。显示同步采用以下契约：

- Web 与微信小游戏：`renderPoints` 是 `R_i` 按稳定棋盘次序的枚举，必须全部有效且互异，并满足 `area === renderPoints.length`。territory-v3 逐格绘制 `renderPoints`；`polygon/displayArea` 仅作诊断和 v1/v2 兼容。
- Python/Pygame：`_compute_owned_wall_points` 返回 `R_i`，`_compute_owned_wall_area` 读取同一集合的长度，`_draw_territory_hulls` 逐格绘制该集合；`screen_polygon` 仅作诊断描边/legacy 兼容。
- 领土 Worker、运行时缓存和引擎/搜索快照必须完整复制正式点集，并用局面 revision/请求身份拒绝迟到结果，避免出现新分数配旧着色。版本化 Replay 可省略这个可重算派生集合，但加载后必须由规则引擎重建。

这次同步不改变 territory-v3 计分规则，只让可视领土与已经生效的正式离散分数同源。

## 固定反例

| 场景 | 正式集合与显示要求 |
|---|---|
| 单点、单线或开放链 | 没有安全空腔时 `R_i=F_i`；己方占点仍计分并逐格显示，不能因 `polygon=null` 隐藏。 |
| 安全甜甜圈内孔 | 与外界隔绝且无敌方元素的内孔属于 `B_i`；分数和逐格着色都包含它。 |
| 多个独立安全空腔 | `R_i` 包含每个安全分量的并集；不能只显示单 polygon 能表达的一个区域。 |
| 含敌方元素的空腔 | 该连通分量整块排除，既不计分也不着色；不能只减去敌方占点。 |
| 旧规则兼容 | v1/v2 仍可沿原 polygon 路径显示；恢复/棋谱按所存规则版本解释。 |

教程的固定 size-6 v3 探针在当前源码上得到：初局双方各 `area=1`；L1 开放连接后黑方 `area=2` 且 `renderPoints.length=2`；L2 闭合动作前黑方 `area=4`，动作后 `area=10`、`renderPoints.length=10`、`displayArea=9`，安全空腔点 `[1,1]` 被纳入；L4 终局为黑方 10、白方 1。

## 已执行检查

| 检查 | 当前结果 |
|---|---|
| `node web/tools/sync-implementation-guides.mjs` | 已重建四篇中英文数学/Code 文章。 |
| `node web/tools/sync-implementation-guides.mjs --check` | PASS：四篇生成文件与生成源一致。 |
| `node --unhandled-rejections=strict web/web前端/tests/verify-guide-content.mjs` | PASS：四篇文章、三大章节、公式/伪代码与 11 个源码摘录校验通过。 |
| size-6 v3 教程夹具的当前 `GameEngine` 只读探针 | 已取得上述 area/renderPoints/displayArea 数值；这是规则对象探针，不是界面验收。 |

Web、微信小游戏与 Python 的固定渲染回归结果由主任务在相关测试实际结束后补录；未取得结果前不在此预写 PASS。

## 验证边界

本文没有完成真实浏览器 Canvas 视觉验收、微信开发者工具或真机验收，也没有完成 Pygame 窗口的人工视觉检查。Node/mock、静态生成检查和 Python 单元检查即使通过，也不能替代这些实际运行环境；本文件也不证明任何包已经上传、部署、审核或公开发布。
