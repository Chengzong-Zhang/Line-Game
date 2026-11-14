# 几何空间视觉与交互规范

日期为 2026-11-14。候选工作树为 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`，实施分支为 `codex/geometric-space-ui-20261114`，设计前基线为 `0d3e9e04`。本规范对应大厅、开局设置、对局、拓扑编辑、结算、复盘、指南和致谢。共享参数位于 `web/web前端/PresentationTokens.js`。

## 已查看的参考与采用方式

阅读 `working/tmp/ai-vibe-ui-selection-20261113/GEOMETRIC_TACTICAL_SELECTION.md` 后，逐张目视检查下表实图。以下参考用于分析结构，产品界面使用项目自绘几何。

| 已查看本地图像 | 采用特征 | 来源 |
| --- | --- | --- |
| `geometric-products/geist-cross-dark.jpg` | 清楚分区、细边框、统一对齐线、棋盘区域四角定位 | [Geist Grid](https://vercel.com/geist/grid) |
| `creative/spline-focused-product.png` | 空间主体占据中央、辅助工具沿侧边分布、冷静的背景网格 | [Spline](https://spline.design/) |
| `more-built/spellstrike-story-ui.webp` | 行动信息靠近主体、主操作有明确层级 | [Spell Strike 官方案例](https://replit.com/customers/spell-strike) |
| `tools/bolt-home.png` | 电蓝集中表达主操作和活动反馈 | [Bolt](https://bolt.new/) |
| `holographic-strategy/per-aspera-globe.jpg` | 主体周围的轨道、空间骨架、低对比背景连线、边缘状态 | [Per Aspera](https://store.steampowered.com/app/803050/Per_Aspera/) |
| `sphere-geometry/dyson-editor-display.jpg` | 多边形球壳、角度环、窄侧栏、底部空间工具 | [戴森球计划 2022 官方开发预览](https://steamcommunity.com/games/1366540/announcements/detail/3149705520815808246) |
| `angular-ui/elite-7-display.jpg` | 少量分段弧和切角工具区 | [Elite Dangerous](https://store.steampowered.com/app/359320/Elite_Dangerous/) |

Spell Strike 的案例图是实际使用照片，已补看同目录 `spellstrike-public.jpg` 的公开入口图。球壳与空间结构的细节主要依据 Per Aspera 和戴森球计划图。戴森球图保留其 2022 开发预览属性。来源图和来源记录集中保留在上述临时研究目录。

## 表面、文字和边界

| 语义 | 共享路径 | 值与使用位置 |
| --- | --- | --- |
| 页面深底 | `colors.backgroundDeep` | `#040811`，页面外围和遮罩后的空间 |
| 页面底 | `colors.background` | `#070d18`，应用壳与 Mini 清屏 |
| 常规面板 | `colors.panel` | `#0e1929`，大厅卡片、侧栏、阅读背景 |
| 抬升面板 | `colors.panelRaised` | `#142237`，表单、弹窗、主要工具区 |
| 文字 | `colors.ink` | `#eaf2ff`，标题、正文、操作 |
| 次要文字 | `colors.muted` | `#a6b6cc`，说明、元信息 |
| 小字 | `colors.subtle` | `#8194ae`，次要刻度、禁用文字 |
| 面板线 | `colors.border` | `#2d405a`，分区线 |
| 控件线 | `colors.borderStrong` | `#4d6788`，输入和常规操作边界 |
| 电蓝 | `colors.accent` | `#4aa8ff`，主要操作、当前导航、选择反馈 |
| 焦点 | `colors.focus` | `#b3deff`，键盘焦点与选择外圈 |

背景使用 32 逻辑像素的细网格。面板主体使用实色，文字、棋盘和热区具有明确边界。角切长度为 10，集中用于主操作和空间工具。阅读面板使用 8 像素圆角和直边正文。控件焦点线宽为 2，外偏移为 3。装饰图层接受指针穿透，Canvas 装饰与真实命中表分别生成。

正文使用 `PingFang SC → Microsoft YaHei → Noto Sans SC → Segoe UI → sans-serif`。英文标题使用本机 `Barlow Condensed → Bahnschrift SemiCondensed → Arial Narrow`，再进入中文回退。数字与刻度使用本机 `IBM Plex Mono → Cascadia Mono → Consolas → Liberation Mono → monospace`。共享模块提供完整字体栈。此次参数采用系统与本地字体回退，包体包含现有资源链路支持的字体。

正文初始字号 16，密集控制区为 14，辅助标签为 12。阅读正文为 17，行高为 1.85，主栏最大宽度 860，长英文行约束在 68 个字符宽度以内。中文正文沿容器自然换行。公式、代码和确需横向展示的表格采用局部横向滚动。

## 共享模块契约

模块导出五个可 JSON 序列化的纯数据对象，运行时通过现有 Web 模块和 Mini 静态依赖闭包接入。

| 导出 | 消费方 | 契约 |
| --- | --- | --- |
| `PRESENTATION_TOKENS` | Web 壳、Mini 壳、棋盘 | `colors/fonts/spacing/geometry/layout/interaction/states/board/defaults/effects` |
| `MINI_THEME` | Mini 原生 UI | 兼容现有 `background/ink/muted/border/white`，增加 `accent/accentInk` |
| `GEOMETRIC_RENDERER_THEME` | Web Renderer | 兼容现有 `options.theme` 的背景、棋盘、六席、领土和合法步字段 |
| `GEOMETRIC_SURFACE_PALETTE` | Web 与 Mini 曲面 | 全部 15 个玩家 ID 的 `node/line/surface`，surface 为不透明色 |
| `GEOMETRIC_PLAYER_MARKERS` | 高对比绘制 | 全部 15 个玩家 ID 的形状与线型，配合现有玩家名称与席位标识 |

`interaction.accent/focus/separator` 是绘制所需颜色字符串。`states` 保存 default、hover、focus、selected、pressed、primary、disabled、busy、error、recovery 的 fill/stroke/text。`board` 保存专用的底色、边界、真实网格、节点提示、选中外圈和待确认虚线。逻辑尺寸统一使用 CSS 像素或 Mini 逻辑像素，宿主负责 DPR 换算。

显示默认值为 `{ decorationLevel: 'full', motion: 'full' }`。装饰级别采用 full、quiet、off。full 使用静态细网格、角定位和少量刻线，事件辉光半径上限为 8，过渡为 150 ms。quiet 使用静态网格和角定位。off 的装饰图层为空。motion 为 reduced 时采用 `effects.reduced`，过渡和辉光为零。各 profile 的 continuousAnimation 均为 false。低性能路径选择 quiet 或 off。显示偏好的规范化由具体渲染入口负责。

### 现有字段映射

| 现有入口 | 新参数 |
| --- | --- |
| CSS `--bg`、`--bg-deep` | `colors.background`、`colors.backgroundDeep` |
| CSS `--panel`、`--panel-strong` | `colors.panel`、`colors.panelRaised` |
| CSS `--ink`、`--ink-soft`、`--line` | `colors.ink`、`colors.muted`、`colors.border` |
| CSS 新 `--accent-blue`、焦点变量 | `colors.accent`、`colors.focus` |
| CSS `--blue`、`--red`、`--purple`、`--green`、`--orange`、`--cyan` | 相应玩家 palette.node |
| CSS 玩家 `*-deep` | 相应玩家 palette.surface，用于色片、玩家区域背景 |
| Mini `THEME.background/ink/muted/border/white` | `MINI_THEME` 同名字段，white 对应抬升表面 |
| Mini `PLAYER_COLORS`、高对比玩家颜色 | 对应玩家 palette.node，辅以 markers 与席位文字 |
| Renderer 默认 theme | `GEOMETRIC_RENDERER_THEME` |
| Surface 默认 palette 与中性面 | `GEOMETRIC_SURFACE_PALETTE`、`board.neutralSurface` |

Web 可以将模块映射为 CSS 自定义属性，CSS 中保留与 token 一致的启动回退值。Mini 沿现有构建复制和依赖重写流程接入模块。共享文件保持静态，平台状态、存储、偏好和绘制归调用方管理。

## 玩家归属和动作状态

BLACK/WHITE 沿用既有蓝/红身份，其他玩家沿用紫、绿、橙、青及现有扩展色相。全部 15 个 ID 都有明亮节点与连线色，包含 PINK、BROWN、LIME、NAVY、GOLD、TEAL、MAGENTA、SLATE、CORAL。玩家色负责节点、已生效连接、领土与比分身份。

选择使用浅色中性外圈，内层保留玩家身份色，外圈与原元素之间使用深底分隔。待确认动作使用虚线预览，确认后进入真实连接图层。蓝色和青色玩家依靠外圈、线型、形状和席位文字获得清楚的动作状态。高对比模式使用 markers 中的六类形状及多种线型组合，全部席位继续显示已有名称或标签。

领土取规则已确定的拥有区域。二维采用统一透明填色，曲面采用不透明拥有区域颜色，再叠加受控光照。内部同属区域使用一致基础色，真实边界与接缝单独描绘。动作反馈优先级依次为待确认、选中、最近行动、合法提示、静态装饰。

| 状态 | 可见反馈与交互 |
| --- | --- |
| 默认 | 抬升底、清楚边界、文字标签 |
| 悬停 | 边线转电蓝、底色轻微抬升 |
| 聚焦 | 浅色外圈，键盘导航可见 |
| 选中 | 电蓝描边与选中底，保留状态文字 |
| 按下 | 底色加深并显示压下反馈 |
| 禁用 | 独立禁用文字和边界，维持标签可读 |
| 处理中 | 写明正在处理的动作，阻止同一动作重复提交，保留已有取消入口 |
| 错误 | 危险色边界、就近显示原因和现有恢复入口 |
| 恢复 | 恢复状态与可继续操作的入口清楚呈现 |

## 代表性页面

### 大厅与开局

桌面壳最大宽度 1440，两侧留白 24。顶栏左侧为品牌和返回层级，右侧为语言与设置。主区由大尺寸空间棋盘预览和 288 像素开局栏组成。预览使用已有棋盘或自绘几何球壳，旁边集中放置本地、人机、联机与教程入口。选定模式后显示该模式的实际设置。人数、棋盘、起点和行动顺序沿现有控件组织，主要开局操作位于设置区末端。

```text
品牌与当前页面                              语言  设置
┌──────────────────────────────┬────────────────┐
│                              │ 对局模式       │
│       真实棋盘或空间预览      │ 棋盘与人数     │
│                              │ 起点与顺序     │
│                              │ 开始对局       │
└──────────────────────────────┴────────────────┘
教程                 棋谱                 指南与致谢
```

手机顶栏与开局操作保持 44 逻辑像素以上触摸尺寸，页面侧边留白 12。预览和模式设置纵向排列。主要操作使用全宽按钮，辅助入口使用自然换行的紧凑列表。品牌预览高度由可用屏幕空间决定，开局设置可连续滚动。

### 对局、结算与复盘

桌面对局以棋盘为主栏，右侧为 288 像素操作区。比分、行动方与回合信息放在棋盘上方同一结构行，二维/三维和视角复位靠近棋盘工具。动作区依次组织当前动作、确认或取消、现有辅助操作与按需展开设置。结算以正式分数和赢家为主，继续进入复盘和导出。复盘的时间轴位于棋盘下方，播放与单步热区保持 44 像素，分析信息收在侧栏。

```text
返回           行动方与回合                  视图切换
┌──────────────────────────────┬────────────────┐
│ 各席比分                     │ 当前动作       │
│                              │ 确认与取消     │
│           棋盘主体           │ 辅助操作       │
│                              │ 显示设置       │
└──────────────────────────────┴────────────────┘
                 复盘时间轴与播放操作
```

手机比分栏可换行并完整保留全部当前席位。棋盘占据上方主区域，紧凑操作区位于下方，更多操作通过现有展开入口到达。底部额外留出宿主安全区。棋盘旋转、平移、缩放和落子沿现有输入模式处理。模式提示放在实际工具旁，二维/三维按钮给出当前状态。软件曲面、WebGL 与展开视图使用同一套颜色与选择语义。

拓扑编辑器把工具、预览、待提交动作与已生效状态分层呈现。实际可用工具进入热区，空间刻度围绕预览主体。移动端工具按组换行，当前编辑动作与提交按钮就近排列。

### 指南阅读

桌面阅读采用左侧章节目录和居中正文。目录宽度约 240，正文最大宽度 860。顶栏包含文章名、语言、关闭与返回。文章标题、目录和正文沿相同左对齐线组织。正文保留原图、来源、公式、代码、锚点和双语内容。小节间距取 32，段落间距取 16。长公式和代码在自身容器滚动。

手机使用顶部目录按钮和连续正文。文章和语言切换保留明确的加载状态，读取失败显示现有离线回退入口。关闭、返回、直接目录跳转与阅读位置恢复沿既有路由处理。阅读区接管页面纵向滚动，棋盘操作区使用自身输入范围。

### 致谢

致谢沿原文顺序在同一连续阅读区按现有小节分组。每组使用自然标题和内容，姓名、名称、贡献、链接、许可及原顺序进入可滚动正文。桌面可复用章节目录。手机将目录收起到顶部，正文连续浏览。Mini 可复用可见区域缓存，滚动位置与目录跳转使用同一正文坐标。

## 可访问性与受控效果

触摸热区初始目标为 44 × 44 逻辑像素，图标可在热区内保持 18–24 像素。相邻控件间距至少 8。Mini 的胶囊、安全区和 DPR 由平台提供的实际值校准。窄屏、长英文和多人比分采用换行与伸缩容器。键盘焦点、关闭弹窗和返回入口均有可见状态。

光效集中在落子、连接成立、当前选择和主操作。静态几何背景按需绘制并缓存。减少动态效果与低性能档选择同一套降级 profile，实际棋盘、连线、领土、合法提示与必要反馈按各自绘制层维护。性能验收由实施与独立核验角色使用同一棋盘、局面和设备完成。

## 本文件与参数的验证记录

以 Node 直接导入共享模块，对五个导出执行 JSON 往返一致性检查，通过。核对全部 15 个玩家均有 node/line/不透明 surface 和 marker，通过。Renderer 既有默认主题字段覆盖检查通过。触摸目标值为 44，显示默认值与 full/quiet/off/reduced profile 检查通过。

使用 sRGB 相对亮度计算，正文对抬升面板对比度为 14.19，次要文字为 7.75，小字为 5.16。各控件状态文字对对应底色均至少 4.5，主操作为 7.58。15 种玩家节点色对棋盘底色的最低对比度为 6.76。该检查覆盖参数值。真实浏览器、Mini 原生绘制、字体实际度量、手机热区与最终截图由集成验收记录承接。
