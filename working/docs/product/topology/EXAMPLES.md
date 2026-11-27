# 拓扑棋盘最小手算样例

状态：P0 固定样例 v1。样例名与 web/web前端/tests/fixtures/board-topology-v1-fixtures.mjs 对齐；它们是验收期望，不是现有功能通过声明。

## 平面与输入反例

1. legacy-triangle 与 legacy-hexagon：编译后的规范点、相邻关系、真实边界和起点必须逐点等同现有旧棋盘；新格式不能改变旧 replay 的解释。
2. concave-gap：凹盘在同一直线的两个端点之间缺少中间格点。虽然端点共线，路径必须在第一个盘外段停止，不能过滤缺格后重新接上。
3. invalid-self-seam：一条边界出现与自身配对，错误码为 SELF_SEAM。
4. invalid-duplicate-seam：同一边界出现被两条配对复用，错误码为 DUPLICATE_SEAM_OCCURRENCE。
5. invalid-endpoint-map：endpointMap 不是 [0,1] 或 [1,0]，错误码为 INVALID_ENDPOINT_MAP。
6. invalid-starts：两个玩家起点归并为同一规范点，错误码为 DUPLICATE_START_VERTEX；当前对局保持不变。

## 接缝、方向与特殊点

7. arbitrary-nonadjacent-seam：选择两条不相邻、方向不同且不共端点的边界单位边。endpointMap=[0,1] 时两个端点按同向表合并；反向样例 endpointMap=[1,0] 时端点交叉合并。两条边均不再属于真实边界，配对表互为逆。
8. special-vertex-stop：合法粘合可产生局部曲率顶点。若入射方向没有唯一后继，traceRay 的 stopReason 为 SPECIAL_VERTEX；该点不自动分叉。
9. same-endpoints-two-paths：同一规范端点可有两条不同绕行 pathId。切断其中一条后，另一条仍保留起点连通。

## 标准曲面不变量

10. cylinder：两条等长边界链同向单位配对。期望 boundaryComponents=2、eulerCharacteristic=0、orientable=true。
11. mobius：两条等长边界链反向单位配对。期望 boundaryComponents=1、eulerCharacteristic=0、orientable=false；局部标架绕核心一次翻转、两次恢复。
12. torus：两组相对边链同向配对。期望 boundaryComponents=0、eulerCharacteristic=0、orientable=true。
13. klein-bottle：一组相对边链反向、另一组同向配对。期望 boundaryComponents=0、eulerCharacteristic=0、orientable=false。

小尺寸导致自环、同一规范点重叠或不满足标准曲面 link 的预设必须拒绝，不能静默缩小或修补。

## 计分样例

14. planar-donut：六个己方墙点围住一个空样本，无敌时总数为 7；中心有敌方时为 6。
15. double-pocket：敌方只排除所在分量，另一个不接触真实边界的无敌空腔仍计入。
16. boundary-reachable：分量即使无敌、但可达真实边界，也不计入。
17. torus-single-loop：单条非分离墙后余图仍为一个分量。余图有敌时该分量不计；无敌时按已确认离散分量规则计入，不能把该结论表述为单绕圈天然围地。
18. torus-double-loop：两条平行墙将样本分为两个分量；含敌分量排除，另一个无敌分量计入。

所有样例的点、路径和样本按规范 ID 比较；展开图副本不可增加面积。
