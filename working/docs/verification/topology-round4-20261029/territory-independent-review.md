# 第四轮领土独立审查与修复

## 两个复现与处理

1. 真实球面棋局：`sphere`，`gridSize=7`，依次合法落子 `cv:2, cv:14, cv:5`。`u:0,1` 的三个角依次是蓝线、蓝节点、蓝节点；两条边为已走真实单位边，形成合法开放 V，且该面无敌方。另一处存在正式计分分量，原 `pieceHasCountedSide` 屏蔽把该原生开放轮廓也抹掉。现在只对**当前物理连通片**中三顶点均为己方、且该面有至少两条实际走过的边的局部三角 V 放行；之后仍须通过原生轮廓与真实面裁剪，并不将整片可能的另一侧放行。测试保留真实 `components`，同时断言远处 `u:0,0` 不被填色、2D/3D 面样本及比分不变。
2. 无缝图存在一个已显示的开放轮廓和远处两个实际闭墙小腔：其中一腔无敌、另一腔含敌。原代码只在玩家完全没有任何原生多边形时补独立闭墙，因此安全腔漏色。改为逐一补真实、敌方无关的闭合面对偶分量；敌方腔保持空白，重叠方向统一。该反例是有明确面墙的**合成快照**，并非完整合法棋谱，不用它宣称用户截图重放。

## 独立检查

- 球面闭墙扩展来源为 `topologyPaths[].edgeOccurrences` 与明确 seam mate，而不是所有相同规范点的笛卡尔配对。补色限制真实三角面，3D 使用同一 `faceId` 的区域在子面中心采样；3D 的固定细分是近似而不是像素精确投影。
- 复跑原 A 方球面/三角锥显式网 fixture：目标 16 面与其他 48 面逐面断言；真实七步棋局、凹口、内部缺面、2D/3D 和同方绕向通过。独立重跑旧环面面积 61 计分大区、跨缝小腔、非分离墙、敌方空腔以及开放轮廓测试；正式分数未改动。
- 面域不相交、非环绕填色、敌方占据和跨缝拓扑的全部可能组合没有穷举。开放 V 是有限条件的局部修正，不代表任意曲面全局凸包求解；仍需主任务真实浏览器视觉验收。

## 验证

以下命令均 PASS：

```
node web/web前端/tests/verify-territory-independent-round4.mjs
node web/web前端/tests/verify-topology-round4-territory.mjs
node web/web前端/tests/verify-topology-round3-territory.mjs
node web/web前端/tests/verify-topology-round3-screenshots.mjs
node web/web前端/tests/verify-territory-display-round2.mjs
node web/web前端/tests/verify-territory-v3.mjs
```

测试时 SHA-256：`TerritoryDisplay.js` `C2E8BEC14A3D8B0477584D914DB1E9978302722A733E091ED5A7F1803D409D0A`；`TopologySurface3D.js` `B11C75934AD35869473BF7C8C2DD93CF6ADDEB6A8EE0021459B672078D34A027`；`verify-territory-independent-round4.mjs` `9CCDA4081537E6943C77331798C28DC41303B282069819BD97B2FC29056891C6`。后续集成修改需重新核对哈希。
