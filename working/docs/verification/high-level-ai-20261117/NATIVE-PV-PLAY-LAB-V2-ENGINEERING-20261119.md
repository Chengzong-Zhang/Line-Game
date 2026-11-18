# Native 策略价值实验室 v2：工程结果（2026-11-19）

**d0 隔离包已构建、静态资源核对与合成测试通过；尚未进行浏览器或真人验收。** 本次未启动预览服务、浏览器或真实候选推理。

- 候选 SHA-256：`d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15`。
- 包：`working/tmp/high-level-ai-20261117/native-pv-play-lab-v2/580a710637ce3a6efe74f32ffb847419e9fd3509be7f6146fa20651a04da3d94/`，139 项资源。manifest SHA-256 `18463743669df608d071f0acf6bfab44e94c1ca483ded6b488ffc0030debbacd`；build receipt SHA-256 `6e92853449d15c66e8f2ae34940bd1809e0c1f46aa90b9f97eea2c594fea8e47`。
- 静态核验逐项检查 139 项资源长度和哈希、离线 worker、模型哈希、配置中的预算与存储隔离、实际打包的 v2 app/worker/budget/transaction 与源文件字节一致。
- 配置搜索上限 7,500 ms、1024 次模拟、2048 节点、深度 16、证明 75 ms，外部完整回合 10 秒，worker 保留 750 ms 返回余量。时间不足时只缩短剩余搜索时间，不下调模拟上限；实际完成多少须看每步记录。

`node web/tools/verify-native-pv-play-lab-v2.mjs` exit 0。合成时钟/模型/搜索验证 worker 的预算与身份拒绝，以及计算中和发消息前超时；真实 GameController 与 GameEngine 配合模拟画布，覆盖同步慢落子、会导致终局的 PASS、记录写入时跨限以及真实 `_syncSnapshot` 绘制异常导致的重入，检查完整规则状态、动作记录和模拟存档未改变。绘制与系统调度没有在真实浏览器上验证；已按时提交的动作仍可能在超时后才显示。若 `restoreMatchState` 自身失败或恢复状态不一致，程序进入硬故障锁，禁止继续或持久化并保留原存档；此时不声称内存状态已恢复。合成测试覆盖恢复失败信号和锁定条件，真实浏览器下仍待验证。

v2 棋谱使用 `node web/tools/verify-native-pv-play-session-v2.mjs --session ABS_SESSION --candidate-sha256 HEX --report ABS_NEW_REPORT`；可重复 `--session`。合成空局和含 AI 记录的局面通过同源原生重放，篡改预算、接受时间到达 10 秒、模型身份或使用 v1 格式会拒绝。重放不会重新运行模型搜索。

输出目录、localStorage 前缀、session 格式及 Service Worker 路径均为独立 v2；旧实验室包、旧标签、存档和预览服务未改动。具体源码哈希及范围见同名 JSON。

初版 `2b7f0cce0d530ab37dcbfcb27564b278283c1380281fca346c1a9a05aff2b0a2` 保留为历史产物；本报告对应含硬故障锁的后续版本。

真实 Chromium 验收已准备、尚未执行：`web/tools/verify-native-pv-play-lab-v2-browser.mjs`，SHA-256 `47e107eb1de0fd67a4a47d88273ca0a266cdf9d5714c835b1e05011d9b2b2d77`。预制独立监督 job `working/tmp/high-level-ai-20261117/native-pv-v2-browser-supervised-20261119/job.json`，SHA-256 `4e14d3dc3507adfd9a230aa842a414d68eb069683a44e7c8ce9ff15af27c052d`；外层 supervisor 限时 120 秒、worker 限时 115 秒、不重试，固定总截止不变。运行后须同时核监督器 COMPLETE、worker exit 0 与浏览器报告 PASS；真实浏览器行为、进程回收和时延不能由静态检查代替。
