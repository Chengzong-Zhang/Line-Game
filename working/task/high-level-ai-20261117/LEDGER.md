# 持续 Goal 任务表

当前 Goal 为推进完整高水平 AI 与真人对战目标，状态保持 active。基线 `6739adbc`，分支 `codex/high-level-ai-20261117`。阶段完成不能代替整体完成。

## 已对齐

- 首期双人三角边长 11，66 点，RTX 4060 Laptop 本地训练。
- 先校准，再首夜最多约八小时，手机离线优先，电脑提供更强档位，每步最多十秒。
- 主要手机为 iPhone 18 Pro Max。
- 验收方向为稳定击败用户和现有最强 AI，独立对手与盲测。
- 扩展顺序在 EXECUTION-PROMPT.md，全部 Git 与可获取 PR 纳入审查。

## 实际派工

| 任务 | agent 与实际调度参数 | 独占范围 | 状态 |
| --- | --- | --- | --- |
| 全部提示词及需求 | all_prompt_inventory，gpt-6.1-terra/high | PROMPTS.md、prompt-inventory.json | 577 文件扫描，47 份入选来源均全文阅读，链接/忽略范围明示 |
| Git/PR 与架构 | full_history_architecture，gpt-6.1-terra/high | HISTORY-ARCHITECTURE.md、history-summary.json | 760 个本地可达提交、全部一个可获取 PR 已清点 |
| 第一性原理和反方 | training_first_principles，gpt-6.1-terra/xhigh | FIRST-PRINCIPLES.md、training-evidence.json | 已完成静态审查 |
| g11 校准 | full_history_architecture，gpt-6.1-terra/high | 新校准脚本、CALIBRATION.md、calibration.json | 25.54 秒完成，11 次非终局教师调用仅一例近终局在一秒预算完成 |
| 方案独立反方 | three_options_adversary，gpt-6.1-terra/xhigh | PLAN-REVIEW.md | 完成并推动修正共享初始状态、授权边界、失败计分和推荐证据级别 |
| 原生叶修复 | native_leaf_fix，gpt-6.1-terra/high | AIEngine.js、新回归及 LEAF-FIX 报告 | 根/递归红绿、完整缓存正常/异常恢复、六项回归完成，提交 787db4d3 |
| 叶修复独立复核 | training_first_principles，gpt-6.1-terra/xhigh | LEAF-REVIEW.md | 最终 ab0419 源码及测试身份复核，限定范围无阻断 |
| 提示词、三版方案和整合 | Sol 总控 | 本表、EXECUTION-PROMPT.md、THREE-OPTIONS.md、硬件与摘要 | 详细版本已写，已向用户呈交三方案选择及 v2 具体资格差异 |

实际最多三个子 agent 活动，无递归派生。共享核心当前只读，原入口目录只读保护。原始扫描、PR 元数据和校准状态放本地 ignored scratch。

## 后续依赖

全提示词覆盖、g11 初校准和三方案反方审查已完成。用户正在选择路线，选择 C 时一次明确未来产品候选的 v2 目标资格、深度/轮次及生成/拟合入口差异，随后落实适用约定和实现。授权内纯非产品研究和所有路线共用工程可先推进，不能借研究命名绕开产品用途约束。

训练、强度、手机实机与准入分别验收，当前尚未启动新训练。目标尚未完成。

总控在最终叶修复字节上复跑前轮完整 31 项 Node 回归，全部通过，42.453 秒，收据 `regressions-after-leaf-v1.json`。另有新增叶转换测试通过。真实手机、当前候选浏览器和总体棋力尚未验证。
