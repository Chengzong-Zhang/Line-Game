# F09 独立 AI 核验

本轮核验固定战术、状态隔离、PASS 合同、实际 Worker 路由和少量小盘完整流程。玩家原始败局尚未取得。产品策略、权重、教师和准入门禁沿用本轮基线，新增的 AIWorker 改动补齐异步结果身份。

## 修正过期测试

`verify-multiplayer-safe-pass.mjs` 的首个断言曾要求遇到可赢终局的 PASS 时立即返回 `canonical-terminal-unique-win`。`verify-multiplayer-standard-defense.mjs` 的防守 16 例已通过，随后在 chain 例末尾同样因强制旧 PASS 断言失败。

当前 `AIPassDiscipline.js` 的 `PASS_DISCIPLINE_CONTRACT.terminalPass` 明确写明 `winning alone never bypasses the policy; prefer a witnessed strictly profitable native-area expansion`。生产 `MultiplayerRuntime.js` 以 V4 包装器应用该合同。原策略已经选择落子时保留它，原策略显式选择 PASS 时才评估安全扩张证书。旧断言与该已存在的合同冲突。

测试改为独立验证原生 PASS 的终局输赢/平局，同时对照未应用外层 PASS guard 的实际策略排名。已有落子排名须保持一致，显式 PASS 被替换时必须给出完整严格获利证书，证书预算耗尽时保留显式 PASS，所有检查均须保留完整源状态。防守严格支配、真实回应模拟、低捕获连切候选过滤和三人 v4 排名保留断言继续执行。

修复后两个测试分别通过 16 个规则/人数/模型组合。此前产品策略保持原有行为。

## 固定战术结果

| 检查 | 本次结果 |
| --- | --- |
| Minimax 防守 | v2/v3 合计 12 局面通过。补强例中原比较策略最多损失 2 节点，当前选择最多损失 0 节点。补偿性吃子交易例保留既有进攻选择 |
| Minimax 状态/Superko | 两个规则版本的异常、预算、分支上限、自动 PASS、根节点风险和历史过滤检查通过 |
| 双人持续连切 | v2/v3 均选 `[2,1]`，4 个原生合法回应分支后仍可形成第二次切断，强制损失下界 1 节点/3 覆盖点，己方持续风险 0 节点/0 覆盖点 |
| 多人 StandardDefense | v2/v3 × 3/4/5/6 人 × Easy/Medium，共 16 组合通过。例中本方修复动作替代暴露动作，独立回应探针验证节点、覆盖损失及捕获约束的严格改进 |
| 三人 v4 策略保留 | v2/v3 × 尺寸 5/7/9，共 6 个既有 shortlist 与当前策略精确相同 |
| 真实 Worker | StandardDefense 的实际 AIWorker READY/RESULT 路径通过，模型身份和源快照保持检查通过 |

这些是已有策略与固定比较策略的本次回归结果。战术证据的动作域沿对应测试限定，未扩展为全棋力或任意多人强制获胜结论。

## 五局完整流程

固定尺寸 5，输入均为合成标准开局。每一步比较搜索前后的完整规则状态，重新核验动作，并通过原生引擎提交。五局均自然终局。

| 对局 | 动作数 | 显式 PASS | 正式分数 | 最慢决策 ms |
| --- | ---: | ---: | --- | ---: |
| 双人 Minimax depth2 对 Greedy | 11 | 0 | BLACK 7，WHITE 5 | 52.06 |
| 双人 Greedy 对 Minimax depth2 | 12 | 0 | BLACK 5，WHITE 7 | 31.14 |
| 三人当前 Easy | 9 | 0 | BLACK/WHITE/PURPLE 各 5，平局 | 12.04 |
| 四人当前 Easy | 112 | 13 | BLACK 4，WHITE 24，PURPLE 18，GREEN 6 | 202.60 |
| 环面双人通用搜索 | 4 | 1 | BLACK 5，WHITE 4 | 102.64 |

双人普通搜索设置 100ms 绝对决策预算，环面为 100ms、请求深度 3 的 Max-n。Easy 采用当前完整产品路线和独立 PASS 证书预算，因此 202.60ms 项单列保留。

完整增量轨迹保存在 `working/tmp/player-feedback-20261112/async/ai-games-2026-11-12T12-22-23-985Z/`。源码/配置摘要为 `9071ab6584ea02dcab12e3d0f97628b887a0e435237c2c4fb5fce8a417e0fc17`，摘要明细和每步证据见该目录 `summary.json` 及逐局文件。

这些小盘完整局用于检查实际规则和对局闭环。每类样本少，未构成胜率估计、修复前后棋力比较或新模型准入。

## 重跑命令

```powershell
node --unhandled-rejections=strict web/web前端/tests/verify-multiplayer-safe-pass.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-multiplayer-standard-defense.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-minimax-defense.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-minimax-defense-invariants.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-minimax-offensive-cut-chain.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-player-feedback-ai-games-20261112.mjs
```

完整局脚本默认生成独立本地运行目录，避免覆盖历史轨迹。显式传入一个已有运行目录时，仅在源码/配置身份匹配且有终局证据时复用已完成对局。动作或时间上限到达会单列为未完成对局，缺少策略输出会报错。

F09 对玩家所述“稳定连接弱、竞争连接弱、中后期连续被切”的原始局面仍需棋谱、AI 档位与规则/棋盘身份。后续同预算选择和实际回应比较应绑定该完整前缀。
