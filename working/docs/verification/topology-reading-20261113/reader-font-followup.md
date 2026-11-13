# 原生阅读器粗体行宽修复

独立终审发现，标题使用 normal 字体测量换行，实际绘制却使用 bold。320px 英文数学指南的 `4.8 Topology does not specify straightness` 会被排成一行，绘制宽度为 277.13px，超出 264px 可见范围。原探针在中英文三种手机宽度中找到九行超界。

测量函数现支持显式字重，并使用与生产绘制一致的 `sans-serif, Emoji` 字体族。连续阅读的标题、二级目录项，以及兼容分页入口的标题与粗体目录，均按实际字号和字重测量。正文字号和图示继续沿用现有配置。

新增 `reader-font-metrics.test.mjs`，使用真实 `@napi-rs/canvas` 验证以下范围。

- 字重、字号与字体族与生产绘制契约一致。
- 原 320px 英文标题按真实粗体测量正确拆行，全部字符保留。
- 两种语言、320/390/430px、九种文档共 54 组布局，所有正文、标题和目录实际字体行宽处于可见区域内。
- 每节完整标题和正文字符、目录文本及图片数量保持完整。

同一专项修复前 0/3，修复后 3/3，通过和失败均为真实执行，跳过数为零。独立终审的原探针也从九行超界变为零行。日志留在本地临时目录，紧凑收据记录输出哈希。

```text
node --test --test-timeout=180000 wechat/minigame/tests/reader-font-metrics.test.mjs
```

生产构建通过，33 个文件共 20,710,397 字节。既有五文件阅读、缓存、帮助和实际生产主包/Worker 复制桥回归为 26/26，通过后生产代码再次冻结。

```text
node wechat/minigame/tools/build.mjs
node --test --test-timeout=180000 wechat/minigame/tests/production-worker.test.mjs wechat/minigame/tests/reading-flow.test.mjs wechat/minigame/tests/help-result.test.mjs wechat/minigame/tests/reader-cache.test.mjs wechat/minigame/tests/guide-cabin.test.mjs
```

本次只变更 Mini 阅读测量与专项测试。Web 生产源码保持冻结。真实 Canvas 字体测量和复制桥验证属于本地证据，微信宿主与真机仍需对应验收。[机器记录](reader-font-followup.json)
