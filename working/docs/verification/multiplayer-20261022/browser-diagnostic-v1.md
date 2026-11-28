# 启动超时诊断页 v1

入口：`http://127.0.0.1:8782/tests/multiplayer-browser-diagnostic.html`。
原 `multiplayer-browser.mjs`、原始失败记录和生产 Worker 均保持原样。

该独立页面继续计时 COMPUTE 到 RESULT 的完整间隔，保留 3 秒超时、
请求身份、READY、合法动作、状态不变及前后源码 hash 检查。
每次失败额外保存已收到的消息时间、是否收到有效 READY、真实超时耗时、
页面可见性和主线程 long-task 记录。READY 前失败只能定位到加载／初始化／
消息调度阶段，不能进一步直接断定网络故障；long-task 也不是因果证明。

为了区分测试页自身的额外工作，这个诊断版本不在冷启动循环之前先创建
一个立即销毁的 Worker，页面只显示简短结果，完整记录仍写入原本地报告
目录。这两处改变必须随诊断结果报告，不能将此页面的数据替换或改写
原测试页的失败结果。新 Worker 不代表清空浏览器 HTTP 或磁盘缓存。

2026-10-23：语法检查和一次 24 请求诊断已完成，最大 854.7 ms，READY
最大 200.3 ms；观察到一次 83 ms 主线程长任务，没有重现首次超过 3 秒
的失败。结果见 `browser-diagnostic-v1-observation.json`，原始记录为
`local_artifacts/multiplayer-20261022/browser/report-1792689258965.json`。
该结果绑定集成 probe 优化前的 v4 源码。

原版严格汇总工具固定核验原 harness 身份，不能直接把诊断记录当作其
通过证据。本页的独立观察汇总命令为：

```powershell
node web/tools/summarize-multiplayer-browser-diagnostic.mjs local_artifacts/multiplayer-20261022/browser/report-1792689258965.json docs/verification/multiplayer-20261022/browser-diagnostic-v1-observation.json
```

输出采用独占写入；复测须选择新的输出文件名。汇总核对覆盖、消息轨迹、
模型标识和计时，不把没有重现故障当作故障原因已查明。
