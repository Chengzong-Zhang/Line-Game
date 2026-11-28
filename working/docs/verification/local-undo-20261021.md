# 本地限次悔棋验证（2026-10-21）

范围：Web 本地对局。默认关闭，次数 1–10（默认 3），与提示、读秒共用设置区；操作按钮在提示旁。次数为本局共用额度。联机、教学、复盘、终局和设置尚未应用时不可悔棋。

语义：撤销自己最近一次落子及后续所有其他方行动，恢复到该次落子前。下一次自身行动提交后，旧窗口失效；使用一次后不能继续撤回更早的自身落子。人人对局由当前行动方使用；AI 回合允许最近行动的真人撤回。跳过关闭上一落子的窗口。重放规则引擎确认实际行动方，包含自动跳过和认输；不按固定人数推测轮转。

恢复保留完整 Superko 历史、逻辑边、根节点、比分、认输与连续跳过。通过已有隔离批量重放接口替换引擎，使旧 AI/提示/领土请求失效。提示不退款，读秒重新开始；悔棋额度及已消耗窗口写入本地存档。训练贡献中将悔棋局标为辅助对局，刷新后保留此标记。

本次命令均退出 0（Node v22.22.3）：

```powershell
node --check 'web/web前端/OnlineApp.js'
node --unhandled-rejections=strict 'web/web前端/tests/verify-local-undo.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-local-game-session.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-local-player-setup.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-hint-worker.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-replay-codec.mjs'
node --unhandled-rejections=strict 'web/web前端/tests/verify-starting-points.mjs'
```

新增回归验证 v1/v2 × 2–6 人 × 三角/六角，共 20 个规则恢复组合；还调用实际 App 处理函数检查扣次数、连续撤回禁止、新局重置、不退提示、保存、失败时保留棋局与额度。Vue 生命周期和 Canvas 在此脚本中使用测试替身。

实际 Chrome 通过本地静态服务 `http://127.0.0.1:8765/` 验证：

- 中文设置开关与键盘设为 2 次，开始新局后按钮显示 2。
- 人人各走一手，悔棋恢复初始棋盘及蓝方回合，剩余 1 次；刷新并跳过教学后仍为 1，旧窗口不能再撤回。
- 人类对 Minimax，真实提示 Worker 将提示从 3 减至 2；人类落子后 AI 思考中可点击悔棋，恢复人类回合，悔棋减为 1，提示仍为 2，读秒恢复 200 秒。
- 390×844 浏览器窄屏：按钮可见；设置区双列，实际 `clientWidth=scrollWidth=241`；中英文文案均可见。已恢复原浏览器视口。

边界：本地浏览器验收；未发布、未验证真实手机触摸或联机端到端。浏览器插件自身的 Grammarly/Zotero 警告不属于应用验证结果。
