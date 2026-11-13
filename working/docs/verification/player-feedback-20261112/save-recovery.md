# F02 浏览器保存失败与重试

本轮末次核验日期为北京时间 2026-11-13。检查 `OnlineApp` 的普通与拓扑保存入口发现，底层 `persistLocalGameSession` / `persistTopologyLocalGameSession` 已能返回失败，上层忽略该返回值。浏览器拒绝写入或额度不足时，棋局继续推进，玩家没有保存失败提示，刷新只能恢复上次成功的动作前缀。

## 真实调用链反例

`verify-local-save-failure-feedback.mjs` 使用生产 `App.setup`、`GameController`、普通/拓扑引擎和持久化方法，在存储边界注入 `QuotaExceededError` 与 `SecurityError`。

先成功保存 1 步，再使接下来的 2 步写入失败。修复前实际命令退出 1，`failed writes need persistent visible status`，预期 true、实际 undefined。旧存档保留在 1 步，内存已经完整推进至 3 步。

## 修改

- `saveLocalMatch` 和逐步持久化调用均处理底层保存结果，保持完整的内存动作、行动方与规则历史。
- 保存失败后，棋盘与现有对局通知持续显示明确原因。通知的普通 5 秒计时器结束后，失败提示仍保留。
- 当前本地对局仅在失败状态显示“重试保存 / Retry save”。重试调用既有保存入口，重新保存当前完整前缀。
- 保存重新成功后清除失败状态，显示完整进度已保存。对局本身、旧成功记录与重试前的规则状态均保持一致。
- 复盘、教学及其他已有保存禁用条件继续生效。存档格式与版本沿用既有定义。

## 验收

普通/拓扑 × 额度/写权限失败共 4 例通过。每例验证旧成功原始字节保持、内存完整 3 步、失败提示跨计时器持续、中英文文案、失败重试无棋局副作用、成功重试完整落盘，以及全新 `App.setup` 恢复后的完整状态、历史与行动方相同。

```powershell
node --unhandled-rejections=strict web/web前端/tests/verify-local-save-failure-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-local-ai-session.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-app-persistence-v1.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-replay-ui-processing-feedback.mjs
```

以上命令已实际通过。测试通过受控存储边界重现失败，浏览器真实额度耗尽及原玩家故障仍需对应设备材料。
