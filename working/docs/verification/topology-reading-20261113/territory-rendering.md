# 拓扑领土均匀染色

## 根因与复现

使用 8×8 环面、`simple-rays-v5`、起点 BLACK `v:1,1` 与 WHITE `v:2,2`，依次落子 `v:5,1`、PASS、`v:1,5`。该合法局面的 BLACK 正式领土为 61，显示几何包含 221 个面片，部分面片由本地轮廓与已计分区域重复覆盖。

小游戏原生 Canvas 对每个面片分别使用 0.2 透明度绘制。白底上，同一所有者的单覆盖内部颜色为 RGBA `(215,228,246,255)`，双覆盖内部变为 `(183,206,239,255)`。既有测试检查面片存在、投影和颜色，缺少重复覆盖后的实际像素断言。本轮新增的两项专项在修复前均失败。

## 修复与双端验证

小游戏 `topology-board.js` 现在把同一玩家的全部有效多边形放进同一个非零绕数路径，统一填充一次。独立轮廓和接缝副本保持各自的子路径，重叠区域统一合成透明度。完整轮廓继续由已有几何算法计算，Worker 返回的 `displayPolygons` 也走同一入口。

网页 `Renderer._drawTopologyTerritories` 已按所有者合批。本轮为该真实入口补充了实际 Canvas 像素回归，核对 Web 与 Mini 几何完全一致，以及 3D 中每个采样面片的所有者与位置一致。覆盖环面、球面、四面体、凹形缺口和孔洞。两端的正式面积、局面状态及路径保持原值。

同一局面的 112 个面内部采样点，在修复后全部为 `(215,228,246,255)`。横向与纵向布局均通过，涵盖单覆盖与双覆盖面片。上下文透明度在绘制后恢复，完整快照内容保持一致。[机器记录](territory-rendering.json)

| 渲染阶段 | 面内部颜色种类 | 样本数 | 原生 Canvas 输出 |
| --- | ---: | ---: | --- |
| 修复前 | 2 | 112 | [修复前图片](screenshots/territory-mini-before.png) |
| 修复后 | 1 | 112 | [修复后图片](screenshots/territory-mini-after.png) |

## 回归

- Mini 新增专项 2/2 通过，包含 Worker 几何、横竖布局、实际像素和快照不变。
- Mini 相关七个测试文件共 20/20 通过，0 跳过。涵盖原生 Canvas、软件 3D 的遮挡/旋转、独立无界面浏览器渲染、缓存更新、拓扑设置和 Worker 标记恢复。
- Web 新增 `verify-topology-territory-uniformity.mjs` 通过，四类局面的双端几何与 3D 采样完全匹配，实际像素通过。
- Web 已有 `verify-topology-round3-territory.mjs`、`verify-topology-round4-territory.mjs`、`verify-topology-surface-visual-v1.mjs`、`verify-topology-controller-render-v1.mjs`、`verify-topology-atlas-visual-v1.mjs` 全部通过，涵盖接缝局部投影、多个区域、敌方孔洞、图表切换和线段显示。

验证使用生产模块、原生 Canvas 库及新建的隔离无界面浏览器测试环境。微信宿主与真机验收待完成。
