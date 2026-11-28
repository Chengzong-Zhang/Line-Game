# 领土与主线程性能优化服务器发布（2026-10-21）

结果：`PASS-CURRENT`，范围为本次冻结候选的 Node 回归、服务器原子部署、资源哈希和服务健康。站点：<https://lifelinegame.cn/>。

- 发布标识：`web-frame-latency-20261021`；资源版本：`20261021-frame-latency2`。
- 实时核验的前置线上版本：`web-local-undo-20261021`。本次在其完整运行资源上合并，不使用整个本地工作区覆盖服务器。
- 功能改动仅涉及 `GameEngine.js`、`GameController.js`、`Renderer.js`、`TerritoryWorker.js`、`TerritoryWorkerPool.js`、`LocalUndo.js`、`OnlineApp.js`。其余更新用于统一模块缓存版本；共 29 个更新文件，完整运行清单 88 个文件。
- 保留线上已有的悔棋、棋盘形状、网页／微信互通、服务端权威落子、账号关联和表情逻辑。`production-overlay.patch` 是忽略缓存版本后的功能差异。
- 后端、数据库、配置、AI 权重未更新；三个服务进程和重启计数均未变化。

性能实现与固定局面证据分别见 [领土流水线](../territory-render-latency-20261021/README.md) 和 [主线程优化](../frame-latency-20261021/README.md)。原规则、完整 Superko 历史、搜索预算和领土结果均保留；原领土核心方法未改动。这些报告描述各自验证范围，不能把本地计算耗时当作线上帧耗时。

## 本次验证

- `predecessor-checks.json`：公网当前版本清单与 37 个顶层源码／入口文件逐字节哈希核对；其余基线资源在服务器切换前再次核对。
- `candidate-checks.json`：合并后的冻结候选通过 18 项 Node 回归、36 个脚本语法检查、76 条模块引用版本检查、发布包清单／哈希及凭据模式扫描。
- `candidate-checks-initial.json`：保留首次检查中测试依赖路径缺失的失败记录。补齐隔离目录中的校验工具，仅重跑该失败项后通过；产品源码没有因此修改。
- `deployment.json`：服务器 88 个运行文件一致；游戏、棋谱收集、微信服务在切换前后均健康；完整回滚目录已保留。
- `public-after.json`：公网 29 个更新资源哈希一致，游戏和棋谱收集健康检查通过。
- `summary.json`：无查询参数首页等于候选 `index.html`，指向新缓存版本；公网发布清单等于冻结清单；微信接口启用。

浏览器控制在本次部署前后均返回 `Codex app tool request failed`。因此真实线上点击、Canvas／Worker 帧耗时和手机实机验收为 `NOT-RUN`；没有将资源检查写成浏览器交互通过。第一轮本地 Canvas／Worker 验证仍是其原版本的历史证据。

本次校验入口（仓库根目录；完整检查首轮仅测试目录依赖缺失，修复后失败项退出 0）：

```powershell
python 'docs/verification/frame-latency-release-20261021/check-release.py'
python 'web/tools/verify_frontend_release.py' --bundle 'local_artifacts/frame-latency-release-20261021'
```

`prepare-release.py` 记录从前置版本制作窄范围合并候选的过程，要求新的空输出目录与匹配的线上基线，不用于重复部署。`prepare-transport.py` 生成无凭据上传脚本。压缩包、候选副本与日志留在忽略目录 `local_artifacts/frame-latency-release-20261021/`；本目录只保留紧凑证据和可复核脚本。源码基于 `19221448d92798d88877b3b9a9c955c2da2a22bd` 加本次已核验工作区改动，未提交或推送 Git。

## 回滚

完整前置版本保存在 `/home/ubuntu/line-game/.deploy-artifacts/web-frame-latency-20261021.rollback-web前端`。部署工作进程独立于 SSH 会话，在切换后校验失败时自动执行回滚。按需要手动回滚前，应确认线上仍为本发布；工具会拒绝覆盖随后发生的更新。

```sh
python3 /home/ubuntu/line-game/.deploy-artifacts/web-frame-latency-20261021/atomic_frontend_release.py rollback --release-id web-frame-latency-20261021
```

本次通过现有 SSH 交互认证，未创建密钥、读取或保存密码；SSH 退出 0。用户授权为本会话“上线服务器”。
