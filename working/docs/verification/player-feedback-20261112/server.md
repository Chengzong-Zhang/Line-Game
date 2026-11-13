# 网页服务器只读核验

核验时间为北京时间 2026-11-12 20:00–20:15。通过本机现有 `lifeline-cloud` 密钥连接，仅查看服务状态、部署收据、源码身份和匿名日志统计，并发出 GET 请求。

## 运行版本与可达性

| 项目 | 本次观察 |
| --- | --- |
| Web 服务 | `lifeline-game.service` active/running，最近启动 2026-10-29 23:33:58 CST，ExecMainStatus 0 |
| 微信共享房间服务 | `lifeline-wechat.service` active/running，最近启动 2026-10-30 12:28:36 CST，ExecMainStatus 0 |
| Nginx | active/running |
| 最近前端激活收据 | `.deploy-artifacts/web-alignment-20261031-local.activation.json`，`ATOMIC_SWITCH_OK`，文件修改时间 2026-11-01 14:18:08 CST |
| 当前前端位置 | `/home/ubuntu/line-game/web/web前端` |
| 当前 Web 模块缓存标识 | 部署构建中的根模块为 `20261031-alignment-local` |
| 服务器自身访问 HTTPS 首页 | GET 200，0.052 秒，1049 bytes |
| 服务器回环访问首页 | GET 200，0.003 秒 |
| 本机 Windows 直连公开首页 | GET 200，0.209 秒，系统 TLS 校验结果 0 |
| 本机 DNS | A 记录解析成功 |

本机 Windows 系统证书链验证通过。本机 Python 的独立信任配置曾返回 issuer 缺失错误，系统证书链下的直连检查随后成功。

## 旧 Worker URL 路由

Nginx 对根目录下 54 个 Worker 依赖模块的两个历史 `v` 值做精确重写，目标为 `frozen-workers/web-topology-fix-20261030-r2/`。脚本 `web/tools/configure_legacy_worker_routing.py` 明确限定根路径、旧 token、前代 manifest、冻结源码及模型哈希，现有测试为 `web/tests/test_legacy_worker_routing.py`。

| 请求 | SHA-256 | bytes |
| --- | --- | --- |
| `/AIWorker.js` | `40bd85925be064a20e996f265a4a569b94e75e7d2fb7baa2c06384a77d6ca6e3` | 19115 |
| `/AIWorker.js?v=20261029-unified-r1` | `9cffe7027de06a35fc33104f19d978f1057e2c7929b14ebb629e510f86163126` | 18536 |
| `/AIWorker.js?v=20261030-player-feedback-r1` | `40bd85925be064a20e996f265a4a569b94e75e7d2fb7baa2c06384a77d6ca6e3` | 19115 |

继续读取实际服务的 `main.js`、`OnlineApp.js`、`LocalAIWorkerFactory.js` 和 `AIWorker.js` 后，确认当前部署已把根模块引用改为 `20261031-alignment-local`。正常新会话请求当前根源码。历史 token 的冻结路由保留旧客户端的依赖闭包。`LocalAIWorkerFactory.js` 仍将原生多人 Hard 的无显式行动顺序分支显式路由到冻结 bundle，显式行动顺序分支采用当前源码入口。

未来发布候选须验证实际导出的引用闭包及 HTTP query 路由，源树根文件哈希只能覆盖其中一个环节。此次查看期间保留了 Nginx 和冻结快照。

## 日志观察

窗口为保留的 2026-11-05 至 2026-11-12 日志。远端先聚合再返回，未保存 IP、账号、请求查询参数、房间内容或原始日志。

- `lifeline-game` journal 共 586 行，9 次异常均为 `AssertionError`，栈末落在 Starlette `StaticFiles.__call__`，上游为 WebSocket ASGI handler。该证据支持某些非静态协议请求进入静态挂载，尚未绑定玩家对局。
- 微信共享房间服务 journal 在该窗口无记录。
- Nginx error 日志包含 114 次 TLS 握手错误，其中 82 次 `bad key share`、30 次 `decryption failed or bad record mac`、2 次 `bad extension`。未观察到 `upstream timed out`、上游连接拒绝或无可用上游的对应记录。握手错误尚未绑定具体玩家。
- 含 Edge User-Agent 的首页和游戏资源记录为 1845 个 200、14 个 301。该窗口这些 Edge 请求均已得到正常响应或跳转。
- 全站记录中的大量 404 涉及常见自动扫描路径，不能据此判定游戏资源缺失。公开根 GET 当前成功，单独 HEAD 请求曾得到 404。

F10 的“玩家 Edge 卡住后关闭代理仍无法访问”尚缺发生时间、具体 URL 和浏览器错误码。现有服务器证据覆盖服务状态、HTTP/TLS 和资源身份，页面主线程/Worker 卡顿需由本地真实入口另验。

## 重跑入口

```powershell
ssh -o BatchMode=yes -o ConnectTimeout=15 lifeline-cloud "systemctl show lifeline-game lifeline-wechat nginx --property=Id,ActiveState,SubState,ExecMainStartTimestamp,ExecMainStatus,WorkingDirectory"
curl.exe --noproxy '*' --connect-timeout 15 --max-time 20 -sS -o NUL -w 'direct_get_status=%{http_code} total_seconds=%{time_total} tls_verify_result=%{ssl_verify_result}' https://lifelinegame.cn/
python -m pytest -q web/tests/test_legacy_worker_routing.py
```

日志统计在服务器内用 Python `gzip`/`re`/`Counter` 处理 `/var/log/nginx/*log*` 与 `journalctl --since 2026-11-05`，只输出类别、计数、源码路径和资源哈希。原始请求无需传到本机。

## 匿名棋谱库核查

后续沿实际服务配置核查数据库，只输出指定游戏记录表的聚合。共享房间库保留一份普通三角棋盘记录，`territory-v3`、边长 7、双人、1 个动作。

`lifeline-training-contributions.service` 的匿名贡献库共有 31 份记录，接收日期为 2026-10-13 至 2026-10-30。四张协议表分别为 26、3、1、1 份，包含 30 份普通棋谱与 1 份拓扑棋谱。每张表各选动作最多的一份做历史读取核验，动作数分别为 77、80、15、9。匿名棋谱原文只保存在本地 `working/tmp/player-feedback-20261112/server/`。

这些记录的协议版本与时间可用于历史兼容回归。反馈发生时间和对局身份尚缺对应证据。四份代表样本的最终校验结果在集成交付报告列出。读取使用 SQLite `mode=ro`，服务及数据写入状态由原服务维持。
