# 领土显示审查（2026-10-29）

## 真源与边界

`GameEngine._getOuterContourFromPoints` 从己方点按六方向右手摸墙，不是数学凸包；`_rawTerritoryUncached` 用避开敌点的 BFS 最短路径逐轮收紧，泛洪验证己方节点和敌方点，先比较周长再比较覆盖面积。v2/v3 还要求实际边界环。v3 的正式 `area` 另按己方点和无敌人的封闭空腔统计；本轮只改显示、不改任何计分或赢家代码。

普通棋盘继续画引擎返回的 `polygon`，零面积轮廓不填色。拓扑无缝 atlas 在独立扩展的原版三角网格中调用同一个 `_computeRawTerritory`；5、9、15 棋盘均有足够的外扩空间，允许轮廓跨出面片而不增加合法计分点。可玩 GameEngine 的尺寸校验和正式计分未修改。坐标非整数、重复坐标或几何邻居不是真实面片边的图块保守不画。

有缝曲面没有全局确定的外侧；其显示使用 `surface-v1` 已正式计算的 `components`：面片三个顶点均在计分集中，且至少一个属于已计空腔时画真实三角面；全部为己方点的三角面仅当三条实际已走的 edge occurrence 存在时画。两个视图共用这些几何；无屏幕跨缝长弦、不为单线制造宽度。此离散面片展示是曲面上的保守延续，不等同于平面最短周长收紧；可能少画靠边的部分面片，且不假设所有非分离回路有单一平面轮廓。三维视图对轮廓进行面片网格采样，是近似显示。含缝曲面依赖快照 `territories[player].components`，如果其他缓存路径不保留该字段，只能保守少画。

## 本机验证

以下 Node 回归通过：

- `node web/web前端/tests/verify-territory-display-round2.mjs`：原算法逐点对照、凹口、面片外展示、单线、敌占孔洞、环面跨缝圆盘和双绕圈之间的带、莫比乌斯跨缝、无长弦、显示前后分数不变、2D/3D 多起点。
- `node web/web前端/tests/verify-territory-v3-renderer.mjs`：普通棋盘轮廓、无面积路径、缓存失效。
- `node web/web前端/tests/verify-topology-atlas-visual-v1.mjs`、`node web/web前端/tests/verify-topology-surface-visual-v1.mjs`：展开图和曲面预览模型、局部路径、组件生命周期。
- `node web/web前端/tests/verify-territory-v2.mjs`、`node web/web前端/tests/verify-territory-v3.mjs`：既有计分回归。

上述为模块/模拟验证，未执行真实浏览器交互、设备验收或部署验证；结算界面挂载与浏览器复核由主任务整合。

## 多起点独立集成检查

`node web/web前端/tests/verify-topology-round2-roots.mjs` 通过：5、15 格及 2–6 人的两根起点身份和每根保护区；真实对局先只连接第二根，再延长一段并由对手合法切断，断开的两节点被删除、两根保留；编码、恢复、失败原子性、复盘、批重放和控制器的旧首点兼容；实际 Node Worker 加载 `AIWorker.js`，正常结果合法并保持源状态、缺根状态被拒绝。旧版 `a1dc6d75aaa2a3afceedb60daf4aacdf70c5f8d4` 的 BoardDefinition 实现对同一 5 格 scalar 起点棋盘计算的 hash `0815891101d47920771fd430af4e6b2121cf832bcf5b021cdda8c427879acfa6` 与当前相等；该单根对照未覆盖全部旧棋盘。额外运行 `verify-topology-persistence-v1.mjs`、`verify-topology-ai-search-v1.mjs` 均通过。
