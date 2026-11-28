# 悔棋功能服务器发布（2026-10-21）

结果：`PASS-CURRENT`，限定为服务器部署、资源哈希和服务健康检查。

- 站点：https://lifelinegame.cn/
- 发布标识：`web-local-undo-20261021`
- 静态资源版本：`20261021-undo-release1`
- 前置线上版本：`web-board-shapes-20261021`（本次实时读取并验证）。
- 只将悔棋功能合入线上版本；功能差异为 `LocalUndo.js`、`LocalGameSession.js`、`OnlineApp.js`、`OnlineAppI18n.js`、`OnlineAppState.js`、`styles.css`，其余更新仅统一缓存版本。
- 本地正在修改的领土渲染、移动端、研究工作未随本次发布。
- 后端、配置、数据库和模型权重未变；三个服务进程和重启计数保持不变。

发布包在 `local_artifacts/local-undo-release-20261021/` 冻结，压缩包不进入 Git。发布通过现有 SSH 密码认证，密码未读取或保存。独立服务器进程完成预检、原子目录切换和部署后检查，SSH 返回 0。

证据：

- `candidate-checks.json`：冻结候选的语法检查及六项 Node 回归，全部退出 0；悔棋覆盖 20 个规则/形状/人数恢复组合。
- `merge-report.json`、`production-overlay.patch`：从实时生产基线合入的范围。
- `release-manifest.json`、`bundle-receipt.json`：候选、前置版本、文件和发布包哈希。
- `deployment.json`：服务器全部 87 个运行时文件一致，游戏、棋谱收集、微信服务在切换前后健康，回滚目录已保留。
- `public-after.json`：公网全部 28 个更新文件哈希及游戏/棋谱收集健康检查通过。
- `summary.json`：公网清单与本地冻结清单逐字节相同。

可复核公网命令（本次退出 0）：

```powershell
python 'web/tools/verify_frontend_release.py' --bundle 'local_artifacts/local-undo-release-20261021'
```

完整回滚目录：`/home/ubuntu/line-game/.deploy-artifacts/web-local-undo-20261021.rollback-web前端`。

经授权的回滚命令：

```sh
python3 /home/ubuntu/line-game/.deploy-artifacts/web-local-undo-20261021/atomic_frontend_release.py rollback --release-id web-local-undo-20261021
```

边界：本地真实浏览器交互在功能实现阶段通过；本次正式站交互复验时浏览器连接返回 `transport closed before response`，因此该项为 `NOT-RUN`，未将公网资源校验写成线上点击流程通过。真实手机触摸仍未验证。
