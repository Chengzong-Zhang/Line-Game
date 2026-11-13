# 连续阅读集成回归跟进

完整 Mini 回归中的 production-worker 中英文两项仍使用旧分页操作，点击“下一页 / Next”并等待页码变化。生产入口已采用连续阅读，其真实操作为“下一节 / Next section”。

生产包测试现沿真实新入口验证下一节、打开目录、返回同一正文位置，再进入致谢并用触摸滚动至最后一项。之后继续原有下棋、AI、试走、认输结算、保存与复盘的完整复制桥流程。两种语言均通过。

兼容入口 `helpDocument('rules')` 的中英文三点规则也已同步修正，明确相邻链或簇都可能受限，覆盖直线、折线与小三角形。只有本次动作实际切断敌方连线时才豁免，起点保护、连接及同形禁手继续检查。新增回归同时检查该兼容入口与生产简明规则。

最终定向运行五个文件共 26 项，26 项通过。命令如下。

```text
node wechat/minigame/tools/build.mjs
node --test --test-timeout=180000 wechat/minigame/tests/production-worker.test.mjs wechat/minigame/tests/reading-flow.test.mjs wechat/minigame/tests/help-result.test.mjs wechat/minigame/tests/reader-cache.test.mjs wechat/minigame/tests/guide-cabin.test.mjs
```

本次生产构建共 20,710,302 字节。两项 production-worker 验证使用实际压缩主包与 Worker，在隔离 JS 环境中经过复制且重排对象键的消息桥。微信真实宿主与真机范围仍待验。

原首轮完整回归及之前 23 项定向记录保留。本页记录其后的适配与新增验证。
