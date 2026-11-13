# 成熟游戏 UI 参考调研

2026-11-13 按用户要求实际检索公开网页，并读取八款成熟游戏的界面资料。五款包含已打开观察的真实游戏截图，三款通过公开产品页面和实际 UI 源码核对交互结构。以下观察分别注明材料类型，原始页面、公开图片及下载源文件保存在本地忽略目录 `working/tmp/topology-reading-20261113/ui-research/`，内容哈希见同目录的[紧凑调研记录](game-ui-references.json)。

本轮检索使用 Brave Search 的公开 HTML 结果。Game UI Database 与 Interface In Game 返回验证页，Firecrawl 请求因额度不足未执行，因此后续改读独立公开来源。检索结果只用于定位来源，表中的设计依据来自已读正文、图像或源码。没有从截图推测字体名称或字号。

## 八款游戏的实际观察

### Civilization VI

已读取 GamePressure 的 PC 界面详解及其科技树截图。正文明确说明同类操作通过 tab 组织，复杂界面提供筛选，教程提示可进一步跳转 Civilopedia。科技树图中的左区容纳筛选、搜索与图例，右区显示主要内容。截图属于科技树，Civilopedia 的完整桌面排版未在本轮截图中核实。[界面详解](https://www.gamepressure.com/sidmeierscivilization6/interface/ze92ba) [已看科技树图](https://www.gamepressure.com/sidmeierscivilization6/gfx/word/587390343.jpg)

LIFELINE 可将三种规则阅读方式放在紧凑 tab 内，将章节导航与主要正文划分出清晰的功能区域。规则概览与正式章节使用同一组稳定锚点，让新手说明能直接抵达完整依据。

### Into the Breach

已读取 Rock Paper Shotgun 对开发者的界面设计访谈并打开两张游戏截图。开发者具体描述，玩家读完三句武器说明仍无法理解，于是把 tooltip 改为显示当前单位如何使用武器的动态图示。截图可见主要战场、选中单位与当前武器的局部说明区。文章同时说明了新手的完整说明和熟练玩家简化显示的安排。[制作访谈](https://www.rockpapershotgun.com/into-the-breach-interface-design) [已看游戏图](https://assets.rockpapershotgun.com/images//2018/03/mech_breach_4-620x349.png)

LIFELINE 每个入门规则小节应从一句可执行说明开始，紧接原有棋盘图或具体局面。例如“落在对方线上会切断它”，下方直接放切断前后的现有图示。数学、实现与历史章节继续完整可达。将规则文字改为泛化口号会损失这一对应关系。

### Balatro

已读取官方 press kit，并打开 `Hand Levels.png` 与 `Decks.png`。前者顶部有 Deck、Vouchers、Poker Hands、Blinds 四类 tab，主体使用对齐的牌型行。当前牌型的解释展开为一句话和五张示例牌。后者把牌组摘要与主要卡牌区域并列显示。两张图都保持分类、当前项目、局部解释的层次。[官方 press kit](https://www.playbalatro.com/press-kit/) [已看牌型图](https://www.playbalatro.com/press-kit/Screenshots/Hand%20Levels.png) [已看牌组图](https://www.playbalatro.com/press-kit/Screenshots/Decks.png)

LIFELINE 的阅读方式 tab 保持短标签，展开后的正文承载解释。章节或角色列表保持对齐，选中状态需要足够明确。示例紧贴正在解释的规则，正文中现有图片继续保留。

### Freeciv

实际读取官方仓库 GTK4 `helpdlg.c`。帮助对话框包含主题 tree view、正文独立 scrolled window、自动换行的 text view、展开和收起主题树，以及 Back、Forward、Close 与阅读历史。此项依据为源代码，未在本轮运行 Freeciv 客户端。[实际帮助 UI 源码](https://github.com/freeciv/freeciv/blob/master/client/gui-gtk-4.0/helpdlg.c)

LIFELINE 桌面端可使用常驻章节侧栏和独立正文滚动，章节点击后保留目录可用。手机端将同一导航收起为目录按钮，避免目录长期占用正文宽度。侧栏和高亮属于本项目的具体实现选择。

### 0 A.D.

实际读取官方仓库的 `credits.xml` 与 `credits.js`。界面定义了左侧类别 tab、右侧可滚动 creditsText、固定 Close。数据按 programming、art、audio、maps、history、community 等类别组织，类别标题与个人姓名使用不同的文本样式。当前源码中可见明确的类别层次和一次连续滚动的名单区域，此项未运行 0 A.D. 客户端。[界面源码](https://github.com/0ad/0ad/blob/master/binaries/data/mods/public/gui/credits/credits.xml) [名单解析与样式源码](https://github.com/0ad/0ad/blob/master/binaries/data/mods/public/gui/credits/credits.js)

LIFELINE 当前的 role/name 连续排版有对应成熟游戏结构。角色名作为清楚的章节标签，姓名与贡献说明保留原始内容和次序。Web 宽屏可并列角色与名单，手机改为上下排列。返回控制固定可达，每个角色通过锚点导航抵达，整份名单自然连续滚动。

### Mini Metro

已读取 Dinosaur Polo Club 官方 press kit，打开其城市选择图。图中当前城市的标题、线路预览和简短说明组成主区域，邻近城市视觉减弱，返回及 Play/Mode 位于稳定位置。官方资料同时提供完整的 Credits 名单及各自分工。该截图属于城市选择界面，游戏内长文帮助的交互未在本轮核实。[官方 press kit 与 credits](https://dinopoloclub.com/press/mini-metro/) [已看城市选择图](https://dinopoloclub.com/wp-content/uploads/2019/09/MM-screenshot-1-1024x576.jpg)

LIFELINE 阅读区的主次应服务当前文章和当前章节。对次级状态使用适度减弱的颜色，保持主要操作标签与内容足够清楚。返回操作可稳定留在阅读区边缘，正文内部减少重复控件。

### Monument Valley

已读取 Josh Glover 的实际使用研究文章，打开四张原始手机截图。包含标题画面、通关画面、照片模式及章节页。照片模式只有 PINCH TO ZOOM 简短指示和底部三个操作，章节页通过大标题、小型 CHAPTER 文案和简短副句建立层次。该来源没有展示完整致谢页，本轮的致谢建议以 0 A.D. 源码为直接依据。[实际使用研究与原始截图](https://joshglover94.wordpress.com/2015/12/03/monument-valley-systemui-research/) [已看照片模式](https://joshglover94.wordpress.com/wp-content/uploads/2015/12/img_2458.jpg) [已看章节页](https://joshglover94.wordpress.com/wp-content/uploads/2015/12/img_2459.jpg)

LIFELINE 的文章标题、章节标题、角色标签与正文采用清晰字号层次。中文长文保持自然字距，正文保留足够行距。章节页的视觉留白可以启发标题层次，技术长文需按其信息密度确定正文排布。

### Lichess

实际读取线上 Learn 页和官方 `runView.ts`。线上入口组织 Chess basics、Practice、Coordinates、Study 等学习方式。实际视图源码将章节侧区、交互棋盘、标题与副标题、当前 goal、进度及完成/重试结果分开。此项核实了页面和实际视图源码，未把源码结构称为本轮屏幕截图。[线上学习入口](https://lichess.org/learn) [实际学习视图源码](https://github.com/lichess-org/lila/blob/master/ui/learn/src/run/runView.ts)

LIFELINE 规则阅读与既有练习入口保持联系。阅读当前规则时，学习目标、示例和“去练习”操作应能对应到同一规则小节，返回时保留阅读位置，完整正文继续可达。

## 建议落到本轮代码的两项重点

1. Web 宽屏提供常驻章节侧栏及当前章节高亮，正文独立滚动。手机使用紧凑标题栏、短标签版本选择和可收起目录。Mini 继续使用全篇连续滚动、目录直达和阅读位置恢复。Freeciv 的实际帮助结构是常驻主题导航的直接依据，Balatro 和 Civ6 的实际资料支持分类与主要内容的组织。
2. 规则正文使用短句、实际例子和紧贴文字的原始棋盘图示，致谢维持角色与名单的层次及连续阅读。Into the Breach 的制作访谈支持情境化图文解释，0 A.D. 的真实 credits 结构支持按类别组织并连续滚动完整名单。

现有暖纸色、深绿与中文兼容字体继续作为项目视觉基础。新布局中的字号、宽度和断点应由 LIFELINE 的窄屏与 Canvas 验收确定。本调研没有测量其他游戏的实际字体或字号，也没有据此给出伪精确的风格参数。

## 验收对应

- Web 宽屏与手机目录保持同一章节集合，切语言、切文章、滚动和键盘跳转后导航与正文一致。
- Mini 的真实 Canvas 测量、裁剪与触摸命中区域使用同一份连续布局，所有章节和原有图片继续可达。
- 数学和实现章节的正文、公式、代码与旧锚点采用改前后覆盖核对，用户指定的主干内容完整保留。
- 双语致谢按原始文件逐项核对名称、贡献内容和顺序，连续滚动可到最后一项。
- 截图与源码研究支持界面决策，最终产品的浏览器、微信宿主和真机结果分别记录。
