# 三章指南改版验证记录

日期：2026-10-23（Asia/Shanghai）。状态：`PASS_LOCAL_DOCUMENTATION_AND_BROWSER_PREVIEW`。

本次把抽象废话版与 Code 的中英文内容分别写成论文与技术报告，两种文章均按“数学、算法、AI”三大章组织。未改动计分、合法性或 AI 行为。此目录是新增证据，不覆盖 `guide-implementation-20261022`。

## 交付范围

| 文章 | 大章 | 小节 | 独立显示公式 | 代码/伪代码块 | 经源码核对的摘录 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 抽象废话版 / Formal Model and Theory | 3 | 20 | 21 | 0 | 0 |
| Code / Algorithm Report | 3 | 25 | 1 | 33 | 11 |

数学版以完整状态、离散领土定义、命题及推导为主，给出编码与步数上界、洪水正确性、收紧终止性、最短路枚举成本、极小极大误差界、图表示的条件性优势和完整对局样本界。分支数上界明确区分当前行动方决策与其他座位的外部认输事件；未把编码上界当成可达性下界，未声称已证明棋力优势或当前 AI 最优。

Code 版以控制流、数据结构、编号伪代码、原始源码和函数定位为主，覆盖自动连线、切断、历史禁手、领土收紧与洪水计分、Minimax、MCTS/PUCT、GNN、五类策略推理与研究训练损失、多人策略与后续搜索、Worker 调度和状态恢复。训练脚本的具体实现与算法名称的标准理论分开说明，未修改或重新训练模型。

共有五个结构化内容模块生成四篇 Markdown，同时供原生 Canvas 阅读器使用。网页保留 TeX 和代码块；Canvas 使用可读的纯文本公式和编号代码。网页目录可跳转，原生目录可跳转并返回；数学插图固定在正文小节，避免旧的关键词匹配把图片插进目录。

## 工作区与一致性

- Web：`C:/coding/py/line game`，分支 `codex/ai-improvement-recovery-20261021`。
- Mini Game：`C:/Users/zcz/.codex/worktrees/wechat-minigame/line game`，分支 `codex/wechat-minigame`。
- 五个文章模块及四篇生成文档的字节哈希在两处一致。
- 与本次编辑前 `local_artifacts/guide-three-chapters-20261023/baseline.json` 比较，两处各六个规则/AI 核心文件均保持原哈希：`GameEngine.js`、`AIEngine.js`、`ResearchAI.js`、`ModelFreeAI.js`、`ThreePlayerSearchAI.js`、`HexFastSearchAI.js`。
- 两处工作区已有无关改动，未清理、覆盖、提交或推送这些工作。

详细文件哈希、尺寸、验证结果和截图哈希见 [receipt.json](receipt.json)。

## 自动检查

在 Web 工作区执行：

```powershell
node web/tools/sync-implementation-guides.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-guide-content.mjs
node web/tools/sync-implementation-guides.mjs --check
node --check web/web前端/OnlineApp.js
```

全部退出码为 0。检查四篇文章与嵌入内容一致、恰好三大章、双语小节一致、目录链接均有唯一目标、目录不混入插图、Canvas 不包含原始 TeX，以及 11 段源码摘录与当前源码一致。

在 Mini Game 工作区执行：

```powershell
node web/tools/sync-implementation-guides.mjs
node wechat/minigame/tools/preview.mjs --build-only
node --test --test-timeout=180000 wechat/minigame/tests/guide-cabin.test.mjs
node web/tools/sync-implementation-guides.mjs --check
node --check web/web前端/GuideContent.js
node --check web/web前端/OnlineApp.js
```

最新完整指南测试 7/7 通过，0 失败，总计 104371.6265 ms。覆盖中英文、320×568 / 390×844 / 430×932、逐段分页保留、全部页面的按钮安全区、每一个目录目标及返回、原插图和包体检查。

两处还执行了以下范围的 `git diff --check -- <paths>`，退出码均为 0：

```text
web/web前端/GuideContent.js
web/web前端/OnlineApp.js
web/web前端/GuideArticleFormat.js
web/web前端/GuideImplementation.js
web/web前端/GuideImplementationNotes.js
web/web前端/GuideMathChapters.js
web/web前端/GuideTechnicalChapters.js
web/web前端/guide/rule/math rule.md
web/web前端/guide/rule/math rule.en.md
web/web前端/guide/interesting/why-code.zh.md
web/web前端/guide/interesting/why-code.en.md
```

Web 范围另含 `web/web前端/tests/verify-guide-content.mjs`；Mini Game 范围另含 `wechat/minigame/src/guide-content.js`、`wechat/minigame/src/help-ui.js` 和 `wechat/minigame/tests/guide-cabin.test.mjs`。未跟踪新文件的内容由同步检查、模块导入和上述测试覆盖；不把 `git diff --check` 说成新文件全部已被 Git 跟踪。

## 实际界面抽查

通过 Codex 浏览器在本地实际操作：

- Web `127.0.0.1:8798`：中文抽象废话版的目录跳到 1.4，上界公式经 MathJax 排版；Code 目录跳到 3.2，显示完整分步 Minimax 伪代码及真实 JavaScript 摘录。
- Mini Game 预览 `127.0.0.1:8797/?width=320&height=568`：英文论文目录区分大章与小节；点击 1.1 跳到正文，公式以纯文本换行；“Contents”返回目录。Code 目录点击 2.1，正文和编号伪代码逐页可读。

截图：

- [Web 数学公式](web-math-zh.png)
- [Web 伪代码与源码](web-code-zh.png)
- [小屏目录](mini-contents-en-320.png)
- [小屏数学表达式](mini-math-en-320.png)
- [小屏伪代码](mini-code-en-320.png)

这些是本地浏览器预览及定向回归证据，不是微信真机验收。没有执行微信上传、部署、公开发布、训练、独立形式化证明验证或无关全量回归。
