# 主控界面补丁独立复核

复核范围为 `main.js` 的 Vue CDN 超时恢复、`TopologyTerritoryExplanation.js`、Web `ReplayInspectorPanel` 接入、原生 `app.js` 的 `inspectReplay` 说明，以及原生播放按钮文案。复核者为 replay_performance，相关界面补丁由主控编写。

## 结果

- `loadScript` 在 8 秒超时或网络错误后清理 timer 与回调并移除失败脚本，继续后备 CDN。已运行原有新回归，另以真实 `main.js` 做独立 VM 矩阵，覆盖预置 Vue、首源网络错误、全部三源超时、脚本完成但缺少 Vue、迟到回调及 timer 清理，全部通过。
- 共享说明读取规则引擎当前领土证书。实际环面反例显示点线面积 21，加计入空分量 3 和 37，合计正式面积 61，同时排除含敌方分量 3。权重、自身覆盖去重、旧缓存字段补全和缓存防篡改回归通过。
- Web 检查 `gameState.territoryPending`，共享格式化器同时检查 snapshot pending。计算中的缓存不会输出旧分量等式。中英文说明与 `territoryBreakdown` 标签均存在。
- 原生说明接入已有 `inspectReplay` 返回值，其 session epoch 与 `replayStateHash` 检查在调用说明前完成。共享说明只格式化当前返回的 snapshot。普通棋盘返回空的拓扑说明。
- 原生 `drawReplayTransport` 使用真实 `ui.label('playReplay' / 'pauseReplay')`，两个语言键均存在。触点高度保持 44，播放文字与单步图标可区分，忙碌时的暂停路径继续可用。对应绘制接口回归通过。

## 发现与处理

首次复核发现仅凭可编辑 `preset='klein-bottle'` 就声明具体方向粘合。已实际构造圆柱棋盘只改 preset 名称，确认真实边界为 8、实际接缝保持方向，而旧说明宣称克莱因瓶反向粘合。主控已移除该 metadata 方向断言，并增加名称编辑不影响实际证书说明的回归。复核后的测试通过，具体默认预设坐标映射由拓扑报告绑定工厂源码说明。

## 复测命令

```powershell
node --unhandled-rejections=strict web/web前端/tests/verify-bootstrap-recovery-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-territory-explanation-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-territory-breakdown-v1.mjs
node --test wechat/minigame/tests/replay-play-label-feedback.test.mjs
```

四条命令全部通过。此次复核使用 Node VM、规则引擎和绘制接口替身。真实 CDN、Edge 与微信真机结果由主控对应验收证据记录。
