# 第四轮领土几何审查

## 实现与边界

- 无接缝棋盘原来直接返回原生收紧轮廓，缺失的棋盘面和凹口因此被覆盖。现保留原生右手轮廓、最短路收紧和敌方检查，将候选多边形分别裁到 `view.faces` 的真实三角面；无真实面处不着色。旧测试中要求填入缺面或返回一个整体多边形的断言已按新要求调整，仍检查原生轮廓候选和已有对局。
- 有接缝局使用 `BoardPathProjection.js` 的 `expandPathEdgeOccurrences` 依据显式 seam mate 扩展真实单位边；不做 canonical 端点笛卡尔配对。面补色和局部候选都使用同一副本。
- 球面截图近似局中，边界对侧的副本被合并到同一个局部轮廓后，会在真实墙外额外涂一整条面带。现用实际已走墙边分割面对偶图，若该连通片有可识别的已计分侧，将它的局部轮廓限制在该侧；与此分区无关的独立轮廓仍按原候选处理。某些仅有计分点、没有路径记录的人工或历史快照保留原先的保守回退。
- 全部面片统一正向环绕。此前完整面与裁剪片方向可相反，Renderer 合并同方片作非零环绕填充时，重叠部分可能抵消形成孔；统一方向后不会互相抵消。
- 每片标记原始 `faceId`；3D 仅在该面采样同一面片。3D 仍为固定细分采样近似，并非像素逐点精确投影。此逻辑只修改显示，不改变正式面积、赢家或棋谱版本。
- 无内点的闭曲面面对偶补色仍使用第三轮保守歧义处理；已正式计分的大区域走独立的 counted 面逻辑，不被半曲面规则截断。并不声称已解决任意曲面上的唯一全局凸包或一切歧义边界。

## 验证

以下命令在仓库根执行，均通过：

```
node web/web前端/tests/verify-topology-round4-territory.mjs
node web/web前端/tests/verify-territory-display-round2.mjs
node web/web前端/tests/verify-topology-round3-territory.mjs
node web/web前端/tests/verify-topology-round3-screenshots.mjs
node web/web前端/tests/verify-topology-tetrahedron-3d.mjs
node web/web前端/tests/verify-territory-v3.mjs
```

新增验证将截图近似构造的凹口与内部缺面分开断言；球面和三角锥各执行七步真实合法落子，检查指定面内外、正向面片、全部 3D 子面采样与同面 2D 归属、以及正式比分不变。独立近似 fixture 给出三条真实单位边路径，明确闭合侧为 `x+y<4`；逐一断言 16 个内部面着色、48 个外部面不着色，此前有 9 个外部面错误着色。旧验证还包括跨缝小腔、非分离线、环面歧义、敌方空腔和面积 61 的合法大区域。截图原棋谱缺失，这不是原局精确重放；节点测试不代替真实浏览器、设备和像素验收。图形叠片的 Canvas 实际显示由主任务浏览器检查。

本次验证时 SHA-256：

- `TerritoryDisplay.js`: `13E108AF38C4E5A08C26AD623F5A0B40819A6EC574053E35B35197CEEDAE2A70`
- `TopologySurface3D.js`: `B11C75934AD35869473BF7C8C2DD93CF6ADDEB6A8EE0021459B672078D34A027`
- `BoardPathProjection.js`: `DF421046829E47B7E12A762F25F1489CECB84E1005C960412DC857C2EBD8B075`
- `verify-topology-round4-territory.mjs`: `088237B51CF769941CBDB87E487921009B44085FE633C8847CCD99DF24DB6365`
- `topology-round4-territory-fixtures.mjs`: `E1A17683418E1A469AFAA7C024CF0FAFAA650DD7C4ED57A095210ABE31B98258`

集成时若调整缓存版本或文件内容，以上哈希只证明本次节点检查时的输入，须重新记录最终版本。
