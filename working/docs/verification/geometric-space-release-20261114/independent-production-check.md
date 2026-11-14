# 发布后独立只读核验

2026-11-14，本席在唯一发布执行者通知 Shared、Collector 和 Web 全部切换完成后，通过 `lifeline-cloud` 只读核验实际运行目录、服务进程、数据库身份与公开资源。原始聚合收据为同目录 `independent-production-runtime.json`，逐资源公网收据为 `independent-public-web.json`。

## 线上结果

| 目标 | 实际目录 | 核验 |
| --- | --- | --- |
| Web | `/home/ubuntu/line-game/web/web前端` | `web-geometric-space-20261114-r1`，269 个发布资源与冻结清单逐项匹配 |
| Shared | `/home/ubuntu/line-game/.deploy-artifacts/wechat-service-20261021/release` | `wechat-service-all-20261114-r1`，2,383 个文件与冻结候选逐项匹配 |
| Collector | `/home/ubuntu/line-game/.deploy-artifacts/collector-v2-current-sync-20261023-r2/service` | 243 个文件与冻结候选逐项匹配 |
| 公网 Web | `https://lifelinegame.cn/` | 269 个资源及独立清单共 270 次实际 HTTPS 取回，全部 SHA-256 匹配 |

Shared 清单 SHA 为 `7ff0a015656f9f4547cf18757067cceda9b1468483c2cbe9919949502e9862cd`，Collector 为 `137a9c8ded08eee6bc38be884e351005ffedafaf7f16b38e03a25407bf2f3ad3`，Web 为 `0907c06681f362d413f558a3146aae2b3eda7f50d6d2e8209f76fdcc74cb3c48`。它们均与此前独立审查的候选相符。

Web 目录另保留 `TopologySetup.js`、`TopologySetupPanel.js`、`platform/TutorialHost.js` 和 `platform/runtime.js`。四项 SHA 与切换前基线相等，均属于原保留文件。公开检查逐项流式取回资源，校验实际响应字节并丢弃内容，未创建下载资源副本。检查共约 87.8 秒，0 失败。

四个服务 `lifeline-game.service`、`lifeline-wechat.service`、`lifeline-training-contributions.service` 与 `nginx.service` 均为 active/running。Shared 和 Collector 的进程 cwd 与上述实际运行目录一致。三个实际激活回执分别为 `ACTIVATED_SERVICE_RELEASE`、`ACTIVATED_COLLECTOR_UNIFIED_RELEASE` 和 `ATOMIC_SWITCH_OK`。

## 数据库身份

三项数据库的 device/inode 均与本轮切换前保存的 11/13 基线一致。

| 路径 | device | inode |
| --- | --- | --- |
| `/var/lib/lifeline-wechat/wechat.sqlite3` | 64514 | 1053174 |
| `/home/ubuntu/line-game-data/training-contributions-v1/contributions.sqlite3` | 64514 | 1179987 |
| `/tmp/line-game/game.db` | 64514 | 685015 |

Shared 和 Collector 回执均记录 `databaseRestored=false`，Collector 另记录 `productionDatabaseCopied=false`。本席只读取文件身份和发布收据，未读取用户对局或账号内容。

## 实际服务路线与代表状态

本席直接从 live Shared 树取实际 Python 路由函数，并调用其固定前序树中的实际 Node 验证器。r4、r6 与 Nov13 三条路线的运行指纹、`STATE` 和 greedy AI 行动均通过。新排位创建使用当前指纹 `2ac7f22aa48075d5f0ea72a6fff3dd0cd1f6abbe8003c9e4d9cf6b5b6ffd56d0`，未知运行指纹两例均返回 409。v6 初始状态、权威落子和完整终局重放通过。Collector 对同一 v6 棋谱验证通过，其运行源码与 live Collector 全量哈希相等。

回环与实际公网 `/api/wechat/status` 均返回 enabled=true、protocol=1、默认 `territory-v3`，支持 `territory-v2`、`territory-v3` 与 `surface-v1`，人数为 2–15，天梯标识为 `ladder-v3-conservative`。此处代表状态检查使用合成局面和只读服务状态接口。

本席最终聚合状态为 `PASS_INDEPENDENT_LIVE_RUNTIME_AUDIT` 和 `PASS_INDEPENDENT_PUBLIC_WEB_HASHES`。实际公网浏览器交互由发布执行者另行记录，微信扫码、真实宿主、体验版路由、审核和公开状态继续对应各自渠道证据。

## 本机复核入口

以下工具位于本机忽略目录，保留此次精确执行命令。第一项通过无交互 SSH 读取线上状态并执行合成规则探针，第二项从公网流式读取固定清单的全部资源。

```text
C:/Users/zcz/anaconda3/python.exe -B working/tmp/geometric-space-release-20261114/web/independent-production-audit.py
C:/Users/zcz/anaconda3/python.exe -B working/tmp/geometric-space-release-20261114/web/independent-public-hashes.py
```

两项均退出 0。它们未切换服务、改写配置或生产数据。本席新增的持久文件仅为独立验证收据与本文。
