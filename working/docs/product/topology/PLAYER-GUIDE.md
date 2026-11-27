# 拓扑棋盘：玩家操作指南 / Topology boards: player guide

适用规则：`surface-v1` 与 `board-definition-v1`。旧三角和六角棋盘继续使用各自已有规则；不要用这份说明重解释旧棋谱。

Applies to `surface-v1` and `board-definition-v1`. Legacy triangle and hexagon games keep their existing rules; this guide does not reinterpret old replays.

## 开始一局 / Start a game

先在“拓扑棋盘”设置页选择圆柱、莫比乌斯带、环面或克莱因瓶预设；也可以输入种子生成闭曲线，或沿格线画一个简单边界。点击开局前，系统会验证并冻结完整棋盘、起点和 `boardHash`。之后再改变显示、缩放或切口不会改变这局棋。

Choose a Cylinder, Möbius strip, Torus, or Klein bottle in the Topology board setup; alternatively generate a closed boundary from a seed or draw a simple lattice boundary. Before the game starts, the application validates and freezes the complete board, starts, and `boardHash`. Changing display scale or an unfolded cut afterwards never changes the match.

## 读懂接缝 / Read a seam

同编号的两条边是一个接缝。箭头同向 `[0,1]` 或反向 `[1,0]` 指定端点如何配对，并决定射线从一侧出界后如何进入另一侧。未配对的边才是真实边界；展开图的屏幕边缘本身不是盘外。

Two equally numbered edges form a seam. Same-arrow `[0,1]` or reverse-arrow `[1,0]` specifies the endpoint pairing and how a ray leaves one side and enters the other. Only an unpaired edge is a real boundary; the edge of the unfolded screen is not automatically outside the board.

## 副本、落子与切断 / Copies, moves, and cuts

接缝两侧显示的同一规范编号是同一个棋位。点任一副本都会占据这个棋位一次；它不会产生第二个落子、起点或分数。跨缝连接按实际离散路径追踪；莫比乌斯带跨缝会翻转方向。特殊顶点没有唯一延续时，射线在那里结束，不会擅自分叉。

The same canonical label shown on both sides of a seam is one playable point. Clicking either copy occupies it once; it never creates a second move, start, or score. Connections cross seams along their actual discrete paths, and a Möbius seam reverses direction. At a special vertex without a unique continuation, a ray stops instead of guessing a branch.

## 围地与结算 / Territory and settlement

正式分数不是画面面积。它包含己方节点和线点，并加入不含敌方、且不接触真实未粘合边界的离散分量。接缝不算边界；环面和克莱因瓶没有人为指定的“外面”。因此一条绕一圈的线并不一定围地，结算以棋盘上的离散分量为准。

Official score is not the drawn area. It includes your nodes and line points, plus discrete components containing no enemy and touching no real unglued boundary. A seam is not a boundary, and Torus/Klein boards have no invented outside. A loop which goes around once therefore does not necessarily enclose territory; settlement follows the board's discrete components.

## 保存、复盘与 AI / Saves, replays, and AI

拓扑局会保存完整定义、`boardHash`、逻辑路径、回合和 Superko 历史。导入不匹配的地图会被拒绝，不会退回成三角棋盘。通用拓扑 AI 只保证选择当前棋盘上的合法规范点或 PASS；它不继承固定棋盘模型的强度等级。

A topology match saves its full definition, `boardHash`, logical paths, turn, and Superko history. A replay with a mismatched board is rejected rather than falling back to a triangle. The generic topology AI only guarantees a legal canonical move or PASS on the current board; it does not inherit a strength tier from fixed-board models.
