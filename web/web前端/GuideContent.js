import { implementationMarkdown } from "./GuideImplementation.js?v=20261029-unified-r1";
import { guideHeadingId, isGuideAnchorId, guideReadingParagraphs } from "./GuideArticleFormat.js?v=20261029-unified-r1";

const WHY_TALK_ZH = `# Talk：扩张、防守与破绽

最高指挥官，如果要一句话说明这个游戏为什么值得玩：它有围棋的圈地灵魂，却不只在点与气上较量，而是把点、线、面同时推上战场；它也不像国际象棋、中国象棋、将棋那样依靠不同棋子的能力差异制造复杂度，更不像跳棋主要沿固定吃子路径推进。这里每个节点本质相同，公平而简洁，但一条线的连接或切断会改变整片面的生死。真正抓人的地方，不是“谁占的点更多”，而是每一次扩张都会改变自己的脆弱面。三角棋盘像一条从狭窄前线展开到广阔纵深的战场：靠近大本营，补给短、结构稳；推进到中央，空间变大，防线也被拉长。

> 越想扩张，防线越长，越容易被切开；越想防守，空间越小，越容易被围死。

这是第一组矛盾。扩张带来领土，也带来更长的边界、更薄的连接、更显眼的桥。防守看似稳健，却会把自己压回基点附近，让对手取得外线、压缩你的回旋空间。苏德战场式的张力就在这里：广阔纵深不是免费的，狭窄防线也不是安全的终局。

> 越想快速扩张，就越必须暴露线；越想完全不露破绽，规则又不允许你凭空获得效率。

这是第二组矛盾。棋子之间的线不是装饰，而是补给线，也是对手可以切入的目标。你若追求速度，就会留下尚未闭合的长线、桥点和割点；你若追求完美闭合，又会因为三点限制、可见性规则和落子顺序而付出效率。规则逼迫玩家承认：不存在既高速扩张、又完全无破绽的形状。更妙的是，它会自然制造迫移局面：多下一颗子未必好，因为新节点既可能扩大领土，也可能变成对手下一次切断的跳板。

## 直觉核心

![三人制衡示意](./guide-images/三人制衡.jpg)

三个人的时候更为巧妙，涉及到合纵连横；有时候就会出现图片中这样，谁先走这步棋，谁就会成全另一方的局面。

* 扩张与溃败绑定。多一个节点可能扩大领土，也可能把整条战线变成可被切断的长桥。
* 防守与窒息绑定。退回基点附近可以降低暴露面，但会把战略纵深交给对手。
* 速度与完整性绑定。快速铺开必然留下线，慢速补形又会损失先机。
* 同一性与公平性绑定。每个节点能力相同，复杂性来自结构，而不是来自棋子特权。
* 进攻的本质不是吃子，而是切断基点连通性。真正被消灭的不是一个点，而是一整段失去补给的结构。

所以，这个游戏不是单纯的占点竞赛。它要求玩家在效率、闭合、桥、割点、战线长度和后续空间之间寻找均衡。妙处不在规则复杂，而在规则把所有逃避都封死了：你必须扩张，也必须暴露；你必须防守，也必须留下空间。`;

const WHY_CODE_ZH = implementationMarkdown("whyCode", "zh");

const WHY_THEORY_ZH = String.raw`# Theory：结构、历史与搜索

这篇概览区分棋盘结构、完整规则状态与 AI 搜索。常规棋盘支持 2–15 人，拓扑棋盘支持 2–6 人；各规则版本、起点和棋盘定义仍以当前对局设置为准。

## 一、长程连接从哪里来

对边长为 $n$ 的普通三角棋盘，格点数为

$$
V(n)=\frac{n(n+1)}{2}.
$$

沿三组网格轴，所有共轴端点对的数量为

$$
Q(n)=3\sum_{k=1}^{n}\binom{k}{2}=\frac{n^3-n}{2}.
$$

例如 $n=15$ 时有 120 个格点、1680 对潜在端点。这是候选关系的计数；阻挡、禁交叉、起点与当前占点会限制实际存在的逻辑边。它没有证明可达局面数、博弈树大小或某个复杂度类别，也不用于给不同棋类排难度。

## 二、为什么只看占点不够

完整状态还包含实际逻辑边、当前行动方、规则版本、行动顺序、起点/永久根集、认输、连续 PASS、终局与同形禁手历史。拓扑局还需要规范棋盘定义、接缝与定义哈希。同一占点图可能因历史或逻辑边不同而允许不同动作；恢复、悔棋和搜索必须保留这些信息。

对固定有限棋盘，给每个格点、候选边和有限控制字段分别编码，可以得到表示数量的上界。任意组合未必可达，表示数量也不是完整带历史状态数量；上界不能写成紧确增长率或棋力证据。

## 三、Superko 与 PASS

设 $H$ 为已登记的规则位置哈希集合。被接受的落子必须通过当前版本的同形禁手检查；登记新的位置时 $H$ 扩展。PASS 不按落子增加 $H$，认输也需要独立处理，所以不能说每一步都使 $|H|$ 严格增加。

终止说明还要结合轮转、仍在场人数、连续 PASS 和认输规则：仍在场各方连续跳过一轮时结算，只剩一方时结束。禁止重复落子的约束与这些终局条件共同限制对局；仅凭历史集合单调不能证明全部转移图无环。

## 四、计分、拓扑与 AI

普通 v3 正式分数按离散格点计算：己方点线格点，加上不接触真实边界且不含敌方元素的安全空腔；显示轮廓不决定赢家。闭曲面没有真实外边界，拓扑计分、跨缝路径与多起点连通性应结合数学文章第四章及 Code 第四章阅读，不能直接套用平面外部的直觉。

AI 在有限预算内使用搜索、启发式或已接入模型。桥、割点和起点连通性是有用的结构信息；采用图模型可能是研究方向，但当前没有据此证明模型优越性、最优策略或经校准的胜率。候选训练与正式产品准入分开。

2026-08-26 的长篇形式化保留为历史规则快照，仅讨论当时的 2/3 人实现，不覆盖此后的拓扑、多起点或人数扩展；文件见 guide/interesting/why-theory.20260826.zh.md。当前规则定义请阅读数学文章与实现说明。
`;

const WHY_TALK_EN = `# Talk: Expansion, Defense, and Exposure

Commander, if this game has to be explained in one sentence, it is this: it has the territorial soul of Go, but it does not fight only through points and liberties; it pushes points, lines, and surfaces onto the same battlefield. It also does not create depth like chess, xiangqi, or shogi, where different pieces carry different powers, and it is not like checkers, where play mostly advances through fixed capture paths. Here every node is the same kind of thing: fair, simple, and unified. Yet one connected or severed line can change the life of an entire surface. The central question is not who occupies more points. It is how each expansion changes the shape of your own vulnerability. The triangular board opens from a narrow home front into a wide field: near the base, supply is short and stable; toward the center, space grows, but the front stretches.

> The more you expand, the longer your line becomes, and the easier it is to cut. The more you defend, the less space you keep, and the easier it is to be boxed in.

That is the first contradiction. Expansion gives territory, but also creates longer borders, thinner connections, and visible bridges. Defense looks stable, but it pushes you back toward the base and hands the outside line to the opponent.

> The faster you expand, the more lines you expose. The more you try to hide every weakness, the more efficiency the rules force you to lose.

That is the second contradiction. Lines are not decoration. They are supply routes, and therefore attack targets. If you expand quickly, you leave unfinished long lines, bridges, and articulation points. If you insist on perfect closure, the triangle restriction, visibility rule, and move order make you pay in tempo. The rules force the player to accept that no shape can be both maximally fast and completely unexposed. Even better, the game naturally creates zugzwang: one more friendly node is not automatically good, because it may enlarge your territory or become the opponent's next cutting platform.

## Intuition

![Three-player balance of power](./guide-images/三人制衡.jpg)

With three players, the game becomes even subtler: alliances and counter-alliances come into play, and sometimes a position like the one shown here emerges, where whoever makes this move first ends up enabling another side.

* Expansion and collapse are linked. A new node can enlarge territory or turn the whole front into a cuttable bridge.
* Defense and suffocation are linked. Staying near the base reduces exposure but gives away strategic depth.
* Speed and completeness are linked. Fast growth exposes lines; slow repair loses initiative.
* Unity and fairness are linked. Every node has the same power, so complexity comes from structure, not piece privilege.
* Attacks do not merely capture pieces. They sever connectivity to the base.

The game is not a simple occupation race. It asks the player to balance efficiency, closure, bridges, articulation points, frontage, and future space.`;

const WHY_CODE_EN = implementationMarkdown("whyCode", "en");

// Legacy key remains an alias; the only topology article lives in rulesMath.

const WHY_THEORY_EN = String.raw`# Theory: Structure, History, and Search

This overview separates board structure, complete rule state, and AI search. Ordinary boards support 2–15 players and topology boards support 2–6; the active match still determines the rule version, starting roots, and board definition.

## 1. Where long-range connections come from

An ordinary triangular board of side length $n$ has

$$
V(n)=\frac{n(n+1)}{2}
$$

lattice points. Across the three grid axes, the number of all collinear endpoint pairs is

$$
Q(n)=3\sum_{k=1}^{n}\binom{k}{2}=\frac{n^3-n}{2}.
$$

For $n=15$, these counts are 120 points and 1680 potential pairs. This counts candidate relations. Blocking, crossings, roots, and occupancy constrain the actual logical edges. It proves neither a reachable-position count nor a game-tree size or complexity classification, and does not rank the difficulty of different games.

## 2. Why occupancy alone is insufficient

Complete state also records actual logical edges, the actor, rule version, turn order, starting/permanent roots, resignations, consecutive PASS actions, termination, and Superko history. Topology games additionally need the canonical board definition, seams, and definition hash. Identical occupancy can admit different actions when edges or history differ. Restoration, undo, and search must retain that information.

For a fixed finite board, encoding each point, candidate edge, and finite control field gives an upper bound on representation count. Arbitrary encodings need not be reachable, and representation count does not count complete history-bearing states. An upper bound is not a tight growth rate or evidence of playing strength.

## 3. Superko and PASS

Let $H$ be the registered set of rule-position hashes. Accepted placements must pass the active version's Superko check; registering a new position extends $H$. PASS does not add to $H$ as a placement does, and resignation needs separate treatment. It is therefore incorrect to claim that every action strictly increases $|H|$.

A termination argument must also account for rotation, surviving players, consecutive PASS actions, and resignations: a full consecutive round of PASS among the surviving players ends in scoring, and one surviving player ends the game. Repetition restrictions and these termination rules work together; monotonic history alone does not prove that every state transition forms a DAG.

## 4. Scoring, topology, and AI

Ordinary v3 scores discrete grid points: owned node/line points plus safe pockets that touch no real boundary and contain no enemy element. Display outlines do not decide the winner. Closed surfaces have no real outside boundary. Read chapter four of the mathematical article and chapter four of the Code article for topology scoring, seam paths, and multiple-root connectivity.

AI uses search, heuristics, or admitted models under finite budgets. Bridges, articulation points, and root connectivity are useful structural information. Graph models may be a research direction, but this does not prove model superiority, optimal play, or calibrated win probabilities. Candidate training and product admission remain separate.

The long formalization dated 2026-08-26 is preserved as a historical rule snapshot of the then-current two/three-player implementation. It does not cover later topology, multiple roots, or expanded player counts; see guide/interesting/why-theory.20260826.en.md. Use the mathematical and implementation articles for current rule definitions.
`;

const GUIDE_MARKDOWN = Object.freeze({
  zh: Object.freeze({
    rulesEssential: `【胜利条件】
先记住一件事。连好自己的线，保护它回到起点的路，再去争取更多领土。

玩家轮流在三角网格落子。己方节点和连线经过的格点直接计入领土，不要求闭合。同一格点只算一次。

围出空腔时，每个空腔单独判断。由己方点线隔开、不接触真实边界且不含敌方元素的安全空腔也计分，包括甜甜圈形状的内孔。含敌方元素的空腔不计。开链、单线和多个分开的区域都按这套规则计算，无需形成单一闭环。

例如，你有两个节点，一条线还经过三个格点，这五个格点都计分。后来又围出一块安全空腔，就把空腔中的格点加入；已经算过的格点继续只算一次。

显示轮廓（displayArea）仅用于展示，不决定正式分数。结算比较领土格点数，分数最高的未认输玩家获胜；最高分相同则平局。
![可落子区域示意](./guide-images/可以走的区域png.png)

【核心机制】
落子后，沿三角网格直线可见、且符合阻挡与禁交叉规则的己方节点会自动连线。两点可以隔得很远。整片结构需要沿实际存在的逻辑边，连回己方任一起点。

想进攻时，可以合法落在敌方连线上把它切断。切断后，失去所有起点连通路径的敌方节点与线立即清除。还有另一条路回到起点的部分会保留。

例如，起点 A 只通过 A—B—C 连到前线。A—B 被切断，B、C 就会失联；给 C 补上一条绕回 A 的路，可以保护这段结构。

在拓扑棋盘上，粘合边两侧显示的是同一棋位。直线跨缝后按接缝方向继续，可以沿这条路线寻找另一侧的节点。新局允许同色线经过或交叉，交叉处保留为线点，实际落子后才成为节点；单点不能连接自己。具体拓扑规则可直接跳到数学文章和代码说明的第四章。
![切断示意一](./guide-images/切断1.png)
![切断示意二](./guide-images/切断2.png)

【限制规则】
先看起步保护。受保护起点的距离 1 实际邻点禁止敌方落子。双人普通三角棋盘的新局中，先手没有禁区；其他情况保留保护。随机、自定义起点按各自的实际邻点判断。直接切线也要遵守起点保护。旧棋谱按保存的规则版本解释。
![起点限制示意](./guide-images/起点限制.png)

再看三点限制。不能主动形成三个己方节点构成的相邻链或簇，直线三连、折线三连和小三角形都可能触发。只有本次落子实际切断敌方连线时，才豁免这项限制；连接、起点保护和同形禁手继续检查。
![三点限制示意](./guide-images/三点限制.png)

最后检查同形禁手。一次落子完成后，全局节点与连线状态不能恢复到本局已经出现过的局面。这能避免双方无限互相切断。即使画面看起来相同，之前的行动历史也可能使合法落点不同。

【跳过与结算】
你可以主动跳过；没有合法落点时会自动跳过。所有仍在场的玩家连续各跳过一次后，按正式领土结算。中途有人落子，就重新计算连续跳过次数。

认输后退出行动顺序，其余玩家继续。只剩一方时，该方立即获胜。`,
    rulesWar: `最高指挥官，欢迎来到这片由点与线交织的三角阵地。

【先守住回家的路】
前线部队需要沿补给线连回己方任一大本营。唯一的回家路线被切断，失联的节点和线就会从棋盘上清除。安排下一步时，先看看哪一段连接最需要保护。

【扩张需要照看更长的防线】
三角战场像从狭窄的波德平原展开到广阔东欧平原的苏德战场。靠近大本营，补给路短、容易守，能掌控的空间也小。向中央推进，领土机会更多，防线随之拉长。

每占一个前线点，都值得顺手检查两件事。它怎样连回大本营？对手下一手能切在哪里？稳扎稳打和快速推进，都要为连接留下后手。

【大本营的保护】
受保护起点距离 1 的实际邻点属于禁区，敌方不能落子。双人普通三角棋盘的新局中，先手没有禁区，其他情况保留保护。随机与自定义起点按实际邻点判断，直接切线也要遵守保护。旧战报按保存版本重放。
![起点限制示意](./guide-images/起点限制.png)

【派兵与自动连线】
各方轮流占据网格点。新点沿三角网格直线，向可见的己方节点建立合法、无遮挡且不交叉的补给线。整片前线需要沿实际补给线连回己方任一大本营。
![可落子区域示意](./guide-images/可以走的区域png.png)

【怎样计算安全领土】
己方节点和补给线经过的格点始终计分，不要求闭合。同一格点只算一次。每个安全空腔单独判断，己方点线隔开、不接触真实边界且没有敌方元素的空腔也计分，包括甜甜圈形状的内孔。含敌军的空腔不计。

你可以有多块分开的领土。先保证连接稳固，再观察能否增加一块安全区域。单根补给线按它经过的格点计分，显示时不铺成一片面。填色轮廓会裁剪到实际棋盘范围，保留孔洞和真实外部。

显示轮廓（displayArea）仅用于展示，不决定正式分数。结算看领土格点数。

【阵型与切断】
三个己方士兵不能主动排成紧挨着的链或簇，这包括直线、折线和小三角形。
![三点限制示意](./guide-images/三点限制.png)

如果这一步直接踩在敌方补给线上，并且实际切断它，就可豁免三点限制。其他合法性条件仍需满足。切线后，敌军若失去全部回家路径，就会溃散；如果还有另一条补给线，则可继续留在前线。
![切断示意一](./guide-images/切断1.png)
![切断示意二](./guide-images/切断2.png)

【收兵与结算】
想暂时按兵不动，可以主动跳过。所有仍在场的玩家连续各跳过一次后，按正式领土格点结算；有人落子就重新计数。认输后退出轮转。只剩一方仍在场时，该方立即获胜。去吧，指挥官，愿你的防线坚不可摧。`,
    rulesMath: implementationMarkdown("rulesMath", "zh"),
    topologyGuide: implementationMarkdown("rulesMath", "zh"),
    whyTalk: WHY_TALK_ZH,
    whyCode: WHY_CODE_ZH,
    whyTheory: WHY_THEORY_ZH,
    whyThis: WHY_TALK_ZH,
    thanks: `创始人：zcz
愿景启发：Harmony（第一个帮我做出初始程序的人；没有 Harmony，这个游戏的程序化进程可能会无限期搁置）, zem（第一个认为这个游戏高度程序化、可以编程实现的人）, jhd（和我上课下棋做早期测试，帮我完善了三点限制）, dya（他先手一步封喉，促使我提出了起点处禁区的概念）, yhx（下午大课间经常和我下棋，帮我完善了领土不能穿越的规则）, wy（早期测试）, zz（早期测试）, lzh（早期测试）
产品经理：Gemini(3.1Pro), zcz
游戏算法工程师：zcz, Claude code(Opus4.6/Opus4.7/Sonnet4.6), Harmony, LeoYan
AI算法工程师: zcz, Codex(GPT5.5/GPT6.1-sol/GPT6-astra), Claude code(Sonnet4.6)
AI实验工程师：zcz, Codex(GPT6.1-sol/GPT5.6-sol/GPT5.6-terra/GPT5.6-luna/GPT6-astra/GPT6-luna)
理论分析：zcz， GPT5.5(deep reasearch), Gemini(3.1Pro)
前端开发工程师：Codex(GPT5.4/GPT5.5/GPT6.1-sol/GPT6-sol/GPT6-astra/GPT6-luna), Claude code(Sonnet4.6), zcz
后端开发工程师：Codex(GPT5.4), Claude code(Sonnet4.6), zcz
提示词工程师：zcz, Gemini(3.1Pro/3.1Thinking)
UI设计师：zcz, Codex(GPT5.4/GPT6.1-sol/GPT6-sol/GPT6-astra/GPT6-luna)
UE设计师：zcz, LeoYan, Codex(GPT5.4/GPT6.1-sol/GPT6-sol/GPT6-astra/GPT6-luna), Pigeon
运维工程师：Codex(GPT5.4/GPT6.1-sol), zcz, Claude code(Sonnet4.6)
测试工程师：zcz, LeoYan, Pigeon, Rainy, Codex(GPT6.1-sol/GPT6-sol/GPT6-luna)
审计员：zcz, Codex(GPT5.6-luna/GPT6-sol/GPT6.1-sol)
内测用户：Mandy, zfp, smy, zzd, slz, zxy, Orange, Puppy, yxy, hmy, RobinTian, zjy, wyc, fjh, lh, O, lhh, lhr, jhd`,
  }),
  en: Object.freeze({
    rulesEssential: `【Victory Condition】
Start by keeping your links connected to a starting node. Once that route is secure, look for more territory.

Players take turns placing nodes on a triangular grid. Your nodes and link points always count. No single closed loop is required. Each point counts once.

Every enemy-free pocket separated by friendly points and not touching a true boundary counts. Multiple pockets are evaluated separately, including the inner hole of a donut-shaped structure. Pockets containing an enemy are excluded. Open chains and lone links still score their owned points.

For example, two nodes with three intermediate link points score five points. If you later enclose a safe pocket, add its points, counting any point already included only once.

The displayed outline (displayArea) is for presentation and does not determine the official score. The highest territory score among players who have not resigned wins at settlement. Equal highest scores draw.
![Playable area example](./guide-images/可以走的区域png.png)

【Core Mechanism】
After a placement, friendly nodes visible along a grid line connect automatically when blocking and crossing rules allow it. The endpoints can be far apart. Every surviving structure needs a route through actual logical links to at least one friendly starting node.

To attack, make a legal placement on an enemy link to cut it. Enemy nodes and links with no remaining route to any starting node are removed. Another intact route can keep them alive.

Suppose starting node A reaches the front only through A—B—C. Cutting A—B disconnects B and C. An additional route from C back to A can protect that structure.

On a topology board, the two copies of a glued edge represent the same position. A straight route continues in the direction carried by the seam. Follow it to find nodes across that seam. In new games, friendly links may pass through or cross one another. A crossing remains a link point until a node is placed there; a point cannot link to itself. Chapter four of the mathematical and Code articles explains the topology rules in full.
![Cut example one](./guide-images/切断1.png)
![Cut example two](./guide-images/切断2.png)

【Restrictions】
Check opening protection first. Opponents cannot place on valid distance-one neighbors of a protected starting node. In a new two-player ordinary triangular game, the first player has no protected zone. Other setups keep protection. Random and custom starts use their actual neighbors. Direct cuts must also respect protection. Old replays retain their saved rule version.
![Starting-point restriction](./guide-images/起点限制.png)

Then check the three-point limit. A placement cannot actively form an adjacent chain or cluster of three friendly nodes. Straight chains, bent chains and the smallest triangle can all trigger it. Only a placement that actually cuts an enemy link bypasses this limit. Connectivity, opening protection and Superko still apply.
![Three-point restriction](./guide-images/三点限制.png)

Finally, check Superko. A placement cannot recreate a global node-and-link state already reached in this game. This prevents endless cut-and-recut cycles. Positions that look identical may have different legal moves because their histories differ.

【Passing and settlement】
You may pass voluntarily. Having no legal move causes an automatic pass. All remaining players passing consecutively once each settles territory. Any placement resets that count.

A player who resigns leaves the turn order. The others continue. When only one player remains, that player wins immediately.`,
    rulesWar: `Commander, welcome to a triangular battlefield woven from points and lines.

【Keep a route home】
Every front needs an intact supply route to at least one friendly headquarters. Cut its last route and the disconnected nodes and links disappear. Before advancing, check which link needs protection most.

【Expansion stretches the front】
The triangular field opens like the Eastern Front, from the narrow Polish plain toward the wider East European plain. Near headquarters, supply is short and easier to defend, with little room to control. Advancing toward the center creates more territorial opportunities and a longer front to watch.

For each new forward position, ask how it reaches headquarters and where the opponent can cut next. Both steady development and rapid advances need a follow-up that protects their links.

【Protecting headquarters】
Opponents cannot enter valid distance-one neighbors of a protected starting node. In a new two-player ordinary triangular game, the first player has no protected zone. Other setups keep protection. Random and custom starts use their actual neighbors, and direct cuts must respect protection. Old battle reports retain their saved rule version.
![Starting-point restriction](./guide-images/起点限制.png)

【Deploy and connect】
Players take turns occupying grid points. New positions automatically establish legal, unobstructed, non-crossing supply lines to visible friendly nodes along grid directions. Every front must reach at least one headquarters through actual supply links.
![Playable area example](./guide-images/可以走的区域png.png)

【Counting secure territory】
Your troops and supply lines always count their grid points. No closed loop is required. Each point counts once. Every enemy-free pocket cut off by friendly points and not touching a true boundary counts, including the inner hole of a donut-shaped structure. Multiple pockets are evaluated separately. Pockets containing an enemy are excluded.

You may hold several separate regions. Secure their supply routes, then look for another safe pocket. A lone line scores the points it crosses and receives no area ribbon. Display outlines are clipped to the actual board, preserving holes and the true exterior.

The displayed outline (displayArea) is for presentation and does not determine the official score. Settlement uses territory points.

【Formations and cuts】
Do not actively crowd three friendly nodes into an adjacent chain or cluster. Straight chains, bent chains and the smallest triangle can all trigger this limit.
![Three-point restriction](./guide-images/三点限制.png)

A move that lands directly on an enemy supply line and actually cuts it may bypass the three-point limit. All other legality checks remain. An enemy front with no route home collapses; an alternative supply route can keep it alive.
![Cut example one](./guide-images/切断1.png)
![Cut example two](./guide-images/切断2.png)

【Stand down and settle】
You may pass to hold position. Once all remaining players pass consecutively once each, territory points decide the result. Any placement resets the count. Resigned players leave the turn order; a sole remaining player wins immediately. Go on, Commander. May your lines hold.`,
    rulesMath: implementationMarkdown("rulesMath", "en"),
    topologyGuide: implementationMarkdown("rulesMath", "en"),
    whyTalk: WHY_TALK_EN,
    whyCode: WHY_CODE_EN,
    whyTheory: WHY_THEORY_EN,
    whyThis: WHY_TALK_EN,
    thanks: `Founder: zcz
Vision Spark: Harmony (the first person who helped build an initial program; without Harmony, the game's software path might have stalled indefinitely), zem (the first person who believed the game was highly programmable and could be implemented), jhd (an early class-time playtest partner who helped refine the three-point restriction), dya (whose first-move throat-cut prompted the starting-zone restriction), yhx (a frequent afternoon-break playtest partner who helped refine the rule that territory cannot be crossed), wy (early testing), zz (early testing), lzh (early testing)
Product Lead: Gemini(3.1Pro), zcz
Game Algorithm Engineers: zcz, Claude code(Opus4.6/Opus4.7/Sonnet4.6), hmy, LeoYan
AI Algorithm Engineers: zcz, Codex(GPT5.5/GPT6.1-sol/GPT6-astra), Claude code(Sonnet4.6)
AI Experiment Engineers: zcz, Codex(GPT6.1-sol/GPT5.6-sol/GPT5.6-terra/GPT5.6-luna/GPT6-astra/GPT6-luna)
Theoretical Analysis: zcz, GPT5.5(deep reasearch), Gemini(3.1Pro)
Frontend Engineers: Codex(GPT5.4/GPT5.5/GPT6.1-sol/GPT6-sol/GPT6-astra/GPT6-luna), Claude code(Sonnet4.6), zcz
Backend Engineers: Codex(GPT5.4), Claude code(Sonnet4.6), zcz
Prompt Engineers: zcz, Gemini(3.1Pro/3.1Thinking)
UI Designers: zcz, Codex(GPT5.4/GPT6.1-sol/GPT6-sol/GPT6-astra/GPT6-luna)
UX Designers: zcz, LeoYan, Codex(GPT5.4/GPT6.1-sol/GPT6-sol/GPT6-astra/GPT6-luna), Pigeon
Operations Engineers: Codex(GPT5.4/GPT6.1-sol), zcz, Claude code(Sonnet4.6)
Test Engineers: zcz, LeoYan, Pigeon, Rainy, Codex(GPT6.1-sol/GPT6-sol/GPT6-luna)
Auditors: zcz, Codex(GPT5.6-luna/GPT6-sol/GPT6.1-sol)
Beta Testers: Mandy, zfp, smy, zzd, slz, zxy, Orange, Puppy, yxy, hmy, RobinTian, zjy, wyc, fjh, lh, O, lhh, lhr, jhd`,
  }),
});

const GUIDE_IMAGE_BASE_PATH = "./guide/guide-images/";

const GUIDE_RULE_IMAGE_BLOCKS = Object.freeze({
  zh: Object.freeze({
    rulesEssential: Object.freeze([
      { type: "image", id: "playable", alt: "可落子区域示意", src: `${GUIDE_IMAGE_BASE_PATH}可以走的区域png.png` },
      { type: "image", id: "cut1", alt: "切断示意一", src: `${GUIDE_IMAGE_BASE_PATH}切断1.png` },
      { type: "image", id: "cut2", alt: "切断示意二", src: `${GUIDE_IMAGE_BASE_PATH}切断2.png` },
      { type: "image", id: "start", alt: "起点限制示意", src: `${GUIDE_IMAGE_BASE_PATH}起点限制.png` },
      { type: "image", id: "triangle", alt: "三点限制示意", src: `${GUIDE_IMAGE_BASE_PATH}三点限制.png` },
    ]),
    rulesWar: Object.freeze([
      { type: "image", id: "start", alt: "起点限制示意", src: `${GUIDE_IMAGE_BASE_PATH}起点限制.png` },
      { type: "image", id: "playable", alt: "可落子区域示意", src: `${GUIDE_IMAGE_BASE_PATH}可以走的区域png.png` },
      { type: "image", id: "triangle", alt: "三点限制示意", src: `${GUIDE_IMAGE_BASE_PATH}三点限制.png` },
      { type: "image", id: "cut1", alt: "切断示意一", src: `${GUIDE_IMAGE_BASE_PATH}切断1.png` },
      { type: "image", id: "cut2", alt: "切断示意二", src: `${GUIDE_IMAGE_BASE_PATH}切断2.png` },
    ]),
    rulesMath: Object.freeze([
      { type: "image", id: "triangle", alt: "三点限制示意", src: `${GUIDE_IMAGE_BASE_PATH}三点限制.png` },
      { type: "image", id: "start", alt: "起点限制示意", src: `${GUIDE_IMAGE_BASE_PATH}起点限制.png` },
      { type: "image", id: "playable", alt: "可落子区域示意", src: `${GUIDE_IMAGE_BASE_PATH}可以走的区域png.png` },
      { type: "image", id: "cut1", alt: "切断示意一", src: `${GUIDE_IMAGE_BASE_PATH}切断1.png` },
      { type: "image", id: "cut2", alt: "切断示意二", src: `${GUIDE_IMAGE_BASE_PATH}切断2.png` },
    ]),
  }),
  en: Object.freeze({
    rulesEssential: Object.freeze([
      { type: "image", id: "playable", alt: "Playable area example", src: `${GUIDE_IMAGE_BASE_PATH}可以走的区域png.png` },
      { type: "image", id: "cut1", alt: "Cut example one", src: `${GUIDE_IMAGE_BASE_PATH}切断1.png` },
      { type: "image", id: "cut2", alt: "Cut example two", src: `${GUIDE_IMAGE_BASE_PATH}切断2.png` },
      { type: "image", id: "start", alt: "Starting-point restriction", src: `${GUIDE_IMAGE_BASE_PATH}起点限制.png` },
      { type: "image", id: "triangle", alt: "Three-point restriction", src: `${GUIDE_IMAGE_BASE_PATH}三点限制.png` },
    ]),
    rulesWar: Object.freeze([
      { type: "image", id: "start", alt: "Starting-point restriction", src: `${GUIDE_IMAGE_BASE_PATH}起点限制.png` },
      { type: "image", id: "playable", alt: "Playable area example", src: `${GUIDE_IMAGE_BASE_PATH}可以走的区域png.png` },
      { type: "image", id: "triangle", alt: "Three-point restriction", src: `${GUIDE_IMAGE_BASE_PATH}三点限制.png` },
      { type: "image", id: "cut1", alt: "Cut example one", src: `${GUIDE_IMAGE_BASE_PATH}切断1.png` },
      { type: "image", id: "cut2", alt: "Cut example two", src: `${GUIDE_IMAGE_BASE_PATH}切断2.png` },
    ]),
    rulesMath: Object.freeze([
      { type: "image", id: "triangle", alt: "Three-point restriction", src: `${GUIDE_IMAGE_BASE_PATH}三点限制.png` },
      { type: "image", id: "start", alt: "Starting-point restriction", src: `${GUIDE_IMAGE_BASE_PATH}起点限制.png` },
      { type: "image", id: "playable", alt: "Playable area example", src: `${GUIDE_IMAGE_BASE_PATH}可以走的区域png.png` },
      { type: "image", id: "cut1", alt: "Cut example one", src: `${GUIDE_IMAGE_BASE_PATH}切断1.png` },
      { type: "image", id: "cut2", alt: "Cut example two", src: `${GUIDE_IMAGE_BASE_PATH}切断2.png` },
    ]),
  }),
});

const GUIDE_RULE_IMAGE_ANCHORS = Object.freeze({
  rulesEssential: Object.freeze({
    playable: /胜利条件|territory|objective|playable|落子|occupies/i,
    cut1: /核心机制|切断|cut|connect|link/i,
    cut2: /核心机制|切断|cut|connect|link/i,
    start: /限制规则|起步保护|opening protection|starting/i,
    triangle: /限制规则|三项强制|triangle|formation/i,
  }),
  rulesWar: Object.freeze({
    start: /大本营周围|safe zone|nearest your base|headquarters/i,
    playable: /轮流派出|occupy new grid|alternate sending|links up/i,
    triangle: /三个士兵|smallest possible triangle|crowd three/i,
    cut1: /切断|tactical strike|cuts it|supply line/i,
    cut2: /切断|tactical strike|cuts it|supply line/i,
  }),
  rulesMath: Object.freeze({
    triangle: /迫移|zugzwang|strategy stealing|三点|triangle/i,
    start: /图论连通性|不变基点|连通性公理|Connectivity Axiom|anchor|基点/i,
    playable: /动作空间|Action Space|legal empty vertex|落子/i,
    cut1: /割边|Edge Deletion|split|切断/i,
    cut2: /BFS|极大连通分量|maximal connected component|removed/i,
  }),
});

function resolveGuideImageSrc(src) {
  const value = String(src ?? "").trim();

  if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(value)) {
    return value;
  }

  return value
    .replace(/^\.\.\/guide-images\//, GUIDE_IMAGE_BASE_PATH)
    .replace(/^(?:\.\/)?guide-images\//, GUIDE_IMAGE_BASE_PATH);
}

export function ensureGuideRuleImages(key, blocks = [], language = "zh") {
  const normalizedLanguage = language === "en" ? "en" : "zh";
  const normalizedBlocks = (Array.isArray(blocks) ? blocks : []).map((block) => {
    if (block?.type === "image") {
      return { ...block, src: resolveGuideImageSrc(block.src) };
    }
    if (block?.type === "image-row") {
      return {
        ...block,
        images: (block.images ?? []).map((image) => ({ ...image, src: resolveGuideImageSrc(image.src) })),
      };
    }
    return block;
  });
  const imageBlocks = GUIDE_RULE_IMAGE_BLOCKS[normalizedLanguage]?.[key] ?? GUIDE_RULE_IMAGE_BLOCKS.zh[key] ?? [];

  if (!imageBlocks.length) {
    return normalizedBlocks;
  }

  const imageIds = new Set();
  const rememberImage = (image) => {
    const src = decodeURIComponent(resolveGuideImageSrc(image?.src ?? ""));
    if (src.includes("可以走的区域png.png")) imageIds.add("playable");
    if (src.includes("切断1.png")) imageIds.add("cut1");
    if (src.includes("切断2.png")) imageIds.add("cut2");
    if (src.includes("起点限制.png")) imageIds.add("start");
    if (src.includes("三点限制.png")) imageIds.add("triangle");
  };

  normalizedBlocks.forEach((block) => {
    if (block?.type === "image") {
      rememberImage(block);
    } else if (block?.type === "image-row") {
      (block.images ?? []).forEach(rememberImage);
    }
  });

  const missingImages = imageBlocks
    .filter((block) => !imageIds.has(block.id))
    .map((block) => ({ ...block }));

  if (!missingImages.length) {
    return normalizedBlocks;
  }

  const pending = new Map(missingImages.map((block) => [block.id, block]));
  // The paper has an explicit contents list: keyword matching would place
  // diagrams inside that list. Bind these illustrations to body sections.
  if (key === "rulesMath" && normalizedBlocks.some(block => block.type === "heading3" && /^1\.2\s/.test(block.text))) {
    const sectionImages = { "1.2": ["triangle", "start", "playable"], "2.1": ["cut1", "cut2"] };
    const result = [];
    let section = null;
    const appendSectionImages = () => {
      for (const id of sectionImages[section] ?? []) {
        if (pending.has(id)) result.push(pending.get(id));
        pending.delete(id);
      }
    };
    for (const block of normalizedBlocks) {
      if (/^heading[123]$/.test(block.type)) {
        appendSectionImages();
        section = block.type === "heading3" ? block.text.match(/^(\d+\.\d+)\s/)?.[1] : null;
      }
      result.push(block);
    }
    appendSectionImages();
    return [...result, ...pending.values()];
  }
  const anchors = GUIDE_RULE_IMAGE_ANCHORS[key] ?? {};
  const result = [];

  normalizedBlocks.forEach((block) => {
    result.push(block);
    const text = `${block?.text ?? ""} ${block?.label ?? ""}`.trim();
    for (const [id, image] of pending) {
      if (anchors[id]?.test(text)) {
        result.push(image);
        pending.delete(id);
      }
    }
  });

  return [
    ...result,
    ...pending.values(),
  ];
}

function tokenizeInline(text) {
  const source = String(text ?? "");
  const tokens = [];
  const pattern = /(\[[^\]\n]+\]\([^\)\n]*\)|\*\*[^*]+\*\*|`[^`]+`|\$[^$\n]+\$)/g;
  let lastIndex = 0;

  for (const match of source.matchAll(pattern)) {
    const matchText = match[0];
    const matchIndex = match.index ?? 0;

    if (matchIndex > lastIndex) {
      tokens.push({
        type: "text",
        text: source.slice(lastIndex, matchIndex),
      });
    }

    if (matchText.startsWith("[")) {
      const [, label, href] = matchText.match(/^\[([^\]]+)\]\(([^)]*)\)$/) ?? [];
      let safeHref = null;
      if (/^https?:\/\//i.test(href ?? "") && !/[\x00-\x20<>"'\\]/.test(href)) {
        try {
          const url = new URL(href);
          if (["http:", "https:"].includes(url.protocol)) safeHref = url.href;
        } catch (_) { /* Invalid URLs remain plain text. */ }
      }
      tokens.push(typeof href === "string" && href.startsWith("#") && isGuideAnchorId(href.slice(1))
        ? { type: "anchor", text: label, href }
        : safeHref
        ? { type: "link", text: label, href: safeHref }
        : { type: "text", text: matchText });
    } else if (matchText.startsWith("**") && matchText.endsWith("**")) {
      tokens.push({
        type: "strong",
        text: matchText.slice(2, -2),
      });
    } else if (matchText.startsWith("$") && matchText.endsWith("$")) {
      tokens.push({
        type: "math",
        text: matchText.slice(1, -1).trim(),
      });
    } else if (matchText.startsWith("`") && matchText.endsWith("`")) {
      tokens.push({
        type: "code",
        text: matchText.slice(1, -1),
      });
    }

    lastIndex = matchIndex + matchText.length;
  }

  if (lastIndex < source.length) {
    tokens.push({
      type: "text",
      text: source.slice(lastIndex),
    });
  }

  const normalized = tokens.filter((token) => token.text);

  return normalized.length
    ? normalized
    : [{ type: "text", text: source.replace(/\s+/g, " ").trim() }];
}

function createTextBlock(type, text, extras = {}) {
  const plainText = String(text ?? "").replace(/\s+/g, " ").trim();
  return {
    type,
    text: plainText,
    tokens: tokenizeInline(plainText),
    ...extras,
  };
}

function splitMarkdownTableRow(line) {
  return String(line ?? "")
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isMarkdownTableSeparator(line) {
  return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(String(line ?? "").trim());
}

export function getGuideMarkdown(key, language = "zh") {
  const normalizedLanguage = language === "en" ? "en" : "zh";
  return GUIDE_MARKDOWN[normalizedLanguage]?.[key] ?? GUIDE_MARKDOWN.zh[key] ?? "";
}

export function getGuideMarkdownAsset(key, language = "zh") {
  const normalizedLanguage = language === "en" ? "en" : "zh";
  const assets = {
    zh: {
      rulesEssential: "./guide/rule/essential%20rule.md",
      rulesWar: "./guide/rule/war%20rule.md",
      rulesMath: "./guide/rule/math%20rule.md",
      whyTalk: "./guide/interesting/why-talk.zh.md",
      whyCode: "./guide/interesting/why-code.zh.md",
      whyTheory: "./guide/interesting/why-theory.zh.md",
      thanks: "./guide/Thanks.md",
    },
    en: {
      rulesMath: "./guide/rule/math%20rule.en.md",
      whyTalk: "./guide/interesting/why-talk.en.md",
      whyCode: "./guide/interesting/why-code.en.md",
      whyTheory: "./guide/interesting/why-theory.en.md",
      thanks: "./guide/Thanks.en.md",
    },
  };
  return assets[normalizedLanguage]?.[key] ?? "";
}

// The embedded article remains the fallback for missing or unreadable assets.
// OnlineApp guards the returned map by its language-load generation.
export async function loadGuideMarkdownAssets(language = "zh", fetchAsset = globalThis.fetch) {
  const overrides = {};
  const keys = ["rulesEssential", "rulesWar", "rulesMath", "whyTalk", "whyCode", "whyTheory", "thanks"];
  await Promise.all(keys.map(async (key) => {
    const asset = getGuideMarkdownAsset(key, language);
    if (!asset) return;
    try {
      const response = await fetchAsset(`${asset}?v=20261101-guide-alignment`, { cache: "no-cache" });
      if (!response.ok) return;
      const markdown = await response.text();
      if (markdown.trim()) overrides[key] = markdown;
    } catch (error) {
      console.warn(`Guide markdown asset failed: ${key}`, error);
    }
  }));
  return overrides;
}

export function parseGuideMarkdown(raw) {
  const normalized = String(raw ?? "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) {
    return [];
  }

  const blocks = [];
  const lines = normalized.split("\n");
  let index = 0;

  const flushParagraph = (paragraphLines) => {
    if (!paragraphLines.length) {
      return;
    }
    blocks.push(...guideReadingParagraphs(paragraphLines.join(" ")).map(text => createTextBlock("paragraph", text)));
    paragraphLines.length = 0;
  };

  const paragraphLines = [];

  while (index < lines.length) {
    const trimmed = lines[index].trim();
    if (!trimmed) {
      flushParagraph(paragraphLines);
      index += 1;
      continue;
    }
    if (trimmed.startsWith("```")) {
      flushParagraph(paragraphLines);
      const language = trimmed.slice(3).trim();
      const codeLines = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) {
        index += 1;
      }
      blocks.push({
        type: "codeblock",
        language,
        code: codeLines.join("\n").replace(/\s+$/g, ""),
      });
      continue;
    }
    if (trimmed === "$$") {
      flushParagraph(paragraphLines);
      const mathLines = [];
      index += 1;
      while (index < lines.length && lines[index].trim() !== "$$") {
        mathLines.push(lines[index].trim());
        index += 1;
      }
      if (index < lines.length) {
        index += 1;
      }
      blocks.push({
        type: "mathblock",
        text: mathLines.join("\n").trim(),
      });
      continue;
    }
    if (trimmed.startsWith(">")) {
      flushParagraph(paragraphLines);
      const quoteLines = [];
      while (index < lines.length && lines[index].trim().startsWith(">")) {
        quoteLines.push(lines[index].trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push(createTextBlock("quote", quoteLines.join(" ")));
      continue;
    }
    if (trimmed.startsWith("# ")) {
      flushParagraph(paragraphLines);
      blocks.push(createTextBlock("heading1", trimmed.slice(2), { id: guideHeadingId(trimmed.slice(2)) }));
      index += 1;
      continue;
    }
    if (trimmed.startsWith("## ")) {
      flushParagraph(paragraphLines);
      blocks.push(createTextBlock("heading2", trimmed.slice(3), { id: guideHeadingId(trimmed.slice(3)) }));
      index += 1;
      continue;
    }
    if (trimmed.startsWith("### ")) {
      flushParagraph(paragraphLines);
      blocks.push(createTextBlock("heading3", trimmed.slice(4), { id: guideHeadingId(trimmed.slice(4)) }));
      index += 1;
      continue;
    }
    if (trimmed.startsWith("* ") || trimmed.startsWith("- ")) {
      flushParagraph(paragraphLines);
      blocks.push(createTextBlock("bullet", trimmed.slice(2)));
      index += 1;
      continue;
    }
    if (trimmed.startsWith("|") && index + 1 < lines.length && isMarkdownTableSeparator(lines[index + 1])) {
      flushParagraph(paragraphLines);
      const headers = splitMarkdownTableRow(trimmed).map((cell) => ({
        text: cell,
        tokens: tokenizeInline(cell),
      }));
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].trim().startsWith("|")) {
        rows.push(splitMarkdownTableRow(lines[index]).map((cell) => ({
          text: cell,
          tokens: tokenizeInline(cell),
        })));
        index += 1;
      }
      blocks.push({
        type: "table",
        headers,
        rows,
      });
      continue;
    }
    if (/^-{3,}$/.test(trimmed)) {
      flushParagraph(paragraphLines);
      blocks.push({ type: "divider" });
      index += 1;
      continue;
    }
    if (/^\d+\.\s+/.test(trimmed)) {
      flushParagraph(paragraphLines);
      const [, order, content] = trimmed.match(/^(\d+)\.\s+(.+)$/) ?? [];
      blocks.push(createTextBlock("ordered", content ?? trimmed, {
        order: Number(order ?? 0),
      }));
      index += 1;
      continue;
    }
    if (/^!\[(.*)\]\((.+)\)$/.test(trimmed)) {
      flushParagraph(paragraphLines);
      const [, alt, src] = trimmed.match(/^!\[(.*)\]\((.+)\)$/) ?? [];
      blocks.push({
        type: "image",
        alt: String(alt ?? "").trim(),
        src: resolveGuideImageSrc(src),
      });
      index += 1;
      continue;
    }
    if (/^[^：:\[`$]{1,24}[：:]\s*.+$/.test(trimmed)) {
      flushParagraph(paragraphLines);
      const [, label, value] = trimmed.match(/^([^：:]{1,24})[：:]\s*(.+)$/) ?? [];
      blocks.push({
        type: "meta",
        label: String(label ?? "").replace(/\s+/g, " ").trim(),
        text: String(value ?? "").replace(/\s+/g, " ").trim(),
        tokens: tokenizeInline(value ?? ""),
      });
      index += 1;
      continue;
    }
    if (/^【.+】$/.test(trimmed)) {
      flushParagraph(paragraphLines);
      blocks.push(createTextBlock("callout", trimmed, { id: guideHeadingId(trimmed.replace(/[【】]/g, '')) }));
      index += 1;
      continue;
    }
    paragraphLines.push(trimmed);
    index += 1;
  }

  flushParagraph(paragraphLines);
  return blocks;
}
