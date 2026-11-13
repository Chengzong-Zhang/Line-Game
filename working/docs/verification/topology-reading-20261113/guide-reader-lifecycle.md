# 阅读器生命周期与桌面目录

独立浏览器检查发现，从长文章的末章切到致谢时，阅读容器保留旧滚动位置，初次打开致谢会跳过创始人等前半部分。新增回归在原实现上明确失败。

进一步的真实入口验证发现，根组件虽在模板绑定 `activeGuideKey`，setup 返回对象遗漏该字段。规则组内的指定版本入口因此可能回到第一篇，拓扑直达也会丢失目标。该字段现已正确交给模板。

## 当前行为

- 普通文章、规则子版本或语言切换时，正文从顶部开始，并收起手机目录。语言切换保留所选规则版本。
- 明确打开拓扑指南时，正常进入数学文章并定位既有 `rulesMath-topology` 锚点。
- 手机打开目录后取消，回到同篇文章之前的准确滚动位置。选择章节时按所选目标跳转。
- 桌面在 981px 及以上展示常驻章节侧栏，滚动及点击均更新当前章高亮。侧栏使用语义导航与 `aria-current`，正文锚点支持键盘聚焦。
- 手机保留紧凑折叠目录。暖纸色、深绿文字与既有正文风格继续使用。

桌面侧栏属于本项目的设计取舍，参考成熟策略游戏对清晰功能入口、按需深入解释与紧凑信息层次的处理。Civ VI 的分组入口与 Civilopedia、Into the Breach 的上下文解释、Balatro 官方界面素材提供了设计参考。[Civ VI 界面说明](https://www.gamepressure.com/sidmeierscivilization6/interface/ze92ba) [Into the Breach 界面设计](https://www.rockpapershotgun.com/into-the-breach-interface-design) [Balatro 官方素材](https://www.playbalatro.com/press-kit/)

## 真实浏览器回归

```text
node web/tools/verify-guide-reader-lifecycle.mjs working/tmp/topology-reading-20261113/reader-lifecycle-final
```

使用隔离 headless Chromium 打开完整 Web 生产入口。中英文各覆盖 320px 手机与 1440px 桌面，共四组通过，检查以下行为。

- 从实际数学末章切到致谢，回到顶部且创始人首项可见。
- 普通文章、规则版本和语言切换归顶，目录展开状态重置。
- 手机目录往返恢复偏移，桌面侧栏所选章与高亮一致。
- 拓扑直达的真实数学章节锚点可见，随后普通打开数学文章仍从顶部开始。
- 全过程完整规则状态保持一致，页面无运行异常。

本地 Vue 由测试提供，外部 CDN 请求关闭，MathJax 未参与这组生命周期检查。公式内容及来源使用已有指南检查，微信真实宿主与真机分别验收。[机器记录](guide-reader-lifecycle.json)
