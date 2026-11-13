# 复盘改动独立复核

复盘实现由 replay_performance agent 编写，复核由 async_recovery agent 执行。检查范围为 `ReplayCodec.js`、`OnlineApp.js` 的复盘处理及缓存、`GameController.restoreMatchState` 和完整拓扑恢复。

## 发现并修复

独立加入提交异常回归。控制器先成功恢复第 10 步，再使第 11 步的 `_syncSnapshot` 抛出异常。候选恢复失败后引擎、完整规则状态和既有检查点恢复，`_lastServerActionIndex` 却变为 `undefined`，预期为原来的 10。实际命令 `node web/web前端/tests/verify-replay-navigation-feedback.mjs` 稳定失败。

作者已在 `restoreMatchState` 和 `restoreTopologyState` 的提交前快照中补齐该字段。独立重跑通过，失败后再次恢复第 11 步也成功。错误保持原有可见失败路径。

## 已核验语义

- 缓存仅对显式文档身份、本地、只读复盘启用。设置和已知动作前缀发生变化时重建，离开只读/本地上下文后失效。
- 检查点来自成功规则回放，保存引擎已有完整状态，未接受外部文档提供的未验证状态替代规则动作。随机首尾与回跳对照从头重放，完整 history、逻辑边/路径、行动方、比分和显示最近落子一致。
- 普通 `root-v2` 的 add/relocate 根、配额、PASS、认输和终局均做精确状态对照。
- 球面、环面、克莱因瓶与圆柱的非空完整 `initialTopologyState` 均恢复后逐步对照，保留初态既有历史与路径。
- Codec 的状态哈希复用依赖前一个已实际重放/验证的状态承诺，动作、行动方、效果、事件哈希与文档终局承诺继续校验。
- 导入取消、重试及旧文件保留通过生产 `App.setup` 回归。取消后的旧任务不能替换新文件或释放更新任务的 busy 状态。
- 拓扑效果缓存只保存独立引擎导出的展示数据，对调用方返回副本。逐步导航每动作执行一次，已知随机游标无需额外重放效果动作。
- 本地 AI 会话回归受新增 0ms 让步影响的计时器替身已调整，仅复盘构建期间推进让步微任务，原 AI timeout/watchdog 断言继续受控。
- 作者随后补入 4MiB 的额外检查点编码预算，覆盖完整 Map/Set 状态、设置与长动作前缀键。复核其在候选局部副本上淘汰，失败提交保留原缓存。16KiB 小预算、大真实历史、零预算禁用及超大当前状态不固定的独立回归通过。预算为完整内容的 UTF-16 JSON 编码量，JavaScript 对象运行时开销另计。
- 稀疏动作数组通过 `Array.from` 纳入身份检查，无法使用同长度空槽数组命中已验证检查点。对应拒绝回归通过。

## 本次独立运行

```powershell
node --unhandled-rejections=strict web/web前端/tests/verify-replay-navigation-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-replay-processing-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-replay-ui-processing-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-root-action-session.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-round5-replay-ui.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-local-ai-session.mjs
```

以上命令在容量预算和稀疏前缀改动后再次实际通过。浏览器绘制/按钮操作及微信原生缓存由主控继续核验并绑定最终源码。玩家原始复盘棋谱尚未确认。
