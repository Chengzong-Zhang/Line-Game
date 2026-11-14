# Web 激活与公网验收

2026-11-14，官网 `https://lifelinegame.cn/` 已激活 `web-geometric-space-20261114-r1`。Shared 与 Collector 的 v6 规则依赖同步激活。公网真实 Chrome、完整资源哈希及独立生产复核通过。

## 来源与基线

前端来自 `beea1ab881d514c4c57c12af058aca2d2c19a9fe`，UI 运行时提交为 `279b5d75ecbb79aed9b13f1f7faafe6f1b71dd71`。必要的 Nov13 排位兼容路由已纳入 `e083881c339ad61e423d44cf43e3514475165de0`。本次工具、候选、源文件与检查工具 SHA 见 `web-activation.json`。

发布前实际线上为 `web-player-feedback-20261113-r1`。266 个声明资源逐项匹配，完整 271 文件目录树 SHA 为 `2d9fa29ccfa71236c47a54a44a17bcb86a1764d40ed63ad38e1aa826e7cf6d2f`。归一化发布缓存参数后，与该版本记录的 `5e2ee4bd` 源码无语义漂移。

本次保留已完成的 v6 拓扑连接与领土修复，加入几何空间 UI。候选新增三个呈现模块，23 个文件包含缓存参数以外的变化，243 个资源与基线的内容或语义相同。冻结 Hard Worker 闭包及原根 bundle 的字节一致。四个既有额外兼容模块继续保留，其哈希与基线相等。

## 实际激活

| 目标 | 实际目录或发布标识 | 本次结果 |
| --- | --- | --- |
| Web | `/home/ubuntu/line-game/web/web前端`，`web-geometric-space-20261114-r1` | `ATOMIC_SWITCH_OK`，269 个覆盖资源 |
| Shared | `/home/ubuntu/line-game/.deploy-artifacts/wechat-service-20261021/release`，`wechat-service-all-20261114-r1` | `ACTIVATED_SERVICE_RELEASE`，2,383 个文件 |
| Collector | `/home/ubuntu/line-game/.deploy-artifacts/collector-v2-current-sync-20261023-r2/service` | `ACTIVATED_COLLECTOR_UNIFIED_RELEASE`，243 个文件 |

Web 归档 SHA 为 `e76eed47de11ba2009747c5a386169730f7e6f37356328a35a036932dfca7254`，公开清单 SHA 为 `0907c06681f362d413f558a3146aae2b3eda7f50d6d2e8209f76fdcc74cb3c48`。切换后的完整前端树 SHA 为 `d85ec62fa38cb3f3089f936f875c06e62b71e90edb1ec6acee142931b1acc389`。

Shared 清单 SHA 为 `7ff0a015656f9f4547cf18757067cceda9b1468483c2cbe9919949502e9862cd`，Collector 清单为 `137a9c8ded08eee6bc38be884e351005ffedafaf7f16b38e03a25407bf2f3ad3`。原子服务事务执行了完整基线、进程、配置、数据库身份、写入者、双版本合成数据库、兼容场景及健康门禁。新隔离 stage 的 3,390 项内容全部按 SHA 重建，其中 3,362 项复用原发布资产，新传入差量为 464,498 字节。

配套服务的必要变更为十个规则 JS 文件、Collector 对应四个规则 JS 文件，以及 Shared Python 路由的八行增量。v6 改动会更新当前排位运行指纹，因此候选额外封存 Nov13 完整 1,191 文件运行树，按固定清单和指纹恢复旧排位局。r4、r6 与 Nov13 三条前序路线均逐文件校验。

新路由的 Nov13 指纹为 `02fa411013b297d1712dc745a02b9b6909892ac296df00e636e008d89515e568`，新局使用当前指纹 `2ac7f22aa48075d5f0ea72a6fff3dd0cd1f6abbe8003c9e4d9cf6b5b6ffd56d0`。三条旧路线的实际 Node `STATE` 与 greedy AI、新排位创建、未知指纹 409、v6 初始状态、权威行动、终局重放及 Collector 棋谱验证全部通过。

## 公网与交互

| 检查 | 结果 |
| --- | --- |
| 发布执行者公网 HTTPS 原始字节校验 | 269/269 资源匹配，健康接口通过 |
| 独立公网 HTTPS 校验 | 269 资源与清单，共 270 次请求，全部匹配 |
| 实际 CDN Chrome | 1440×900、390×844、320×568，中文与英文，三组通过 |
| 实际浏览器资源 | 551 次响应，86 种运行时资源，全部匹配 |
| 浏览器完整路径 | 每尺寸真实 Canvas 两步、保存刷新完整状态恢复、偏好恢复、指南保持局面、PASS 结算、导出、复盘跳步与退出 |
| 公网 v6 与 Worker | 圆柱开局、PASS 终局、棋谱导出、真实 `ReplayValidationWorker` 导入及复盘通过 |
| 错误与网络 | 三组页面错误、Worker 错误、请求失败均为 0 |
| 发布回归 | 47 passed，1 skipped，1 既有弃用提示 |

实际浏览器使用隔离用户目录并正常访问 jsDelivr 的 Vue、MathJax 和字体资源，相关响应均为 200。Chrome 对 18 次文本响应省略了初始 UTF-8 BOM，检查工具逐项验证这一确切字节转换，另由独立 HTTPS 原始响应校验完整文件 SHA。

一项既有符号链接测试在 Windows 跳过。弃用提示来自现有 FastAPI TestClient 与 Starlette 的 httpx 组合。早期准备时修正了 Windows 到 Linux 的路径串、新 Collector 运行父目录，以及浏览器检查脚本的模态框等待和 BOM 处理，完整新候选与最终检查均重新通过。

公网浏览器收据为 `web-public-browser.json`，逐项原始响应校验为 `web-public-after.json`。15 张截图、完整浏览器响应记录、逐文件服务基线与原始运行材料保存在 `working/tmp/geometric-space-release-20261114/web/`。本轮交互覆盖隔离浏览器本地真人局与合成权威规则探针，真实账号跨端对局仍待渠道验收。

## 数据与回滚

三个数据库的 device 均为 64514，Shared inode 为 1053174，Collector 为 1179987，Legacy 为 685015，与发布前相同。Shared 与 Collector 激活回执记录 `databaseRestored=false`，Collector 另记录 `productionDatabaseCopied=false`。Legacy 五个后端源文件、Legacy 进程与 Nginx 配置哈希保持原值。

Web 原树位于 `/home/ubuntu/line-game/.deploy-artifacts/web-geometric-space-20261114-r1.rollback-web前端`，完整 SHA 为 `2d9fa29ccfa71236c47a54a44a17bcb86a1764d40ed63ad38e1aa826e7cf6d2f`。Shared 完整原树位于 `.deploy-artifacts/geometric-shared-20261114-r1-activate/rollback`，Collector 原树位于 `.deploy-artifacts/geometric-collector-20261114-r1/activate/staged-runtime`。

以下回滚入口保持相同实时数据库，分别检查完整前后树哈希。Shared 回滚另检查活动局兼容性，v6 活动局或新排位运行指纹会触发门禁。

```text
sudo python3 -B /home/ubuntu/line-game/.deploy-artifacts/geometric-space-release-20261114-r1/atomic_frontend_release.py rollback --release-id web-geometric-space-20261114-r1

sudo python3 -B /home/ubuntu/line-game/.deploy-artifacts/geometric-space-release-20261114-r1/services/tools/activate_geometric_service_release.py shared rollback --manifest /home/ubuntu/line-game/.deploy-artifacts/geometric-space-release-20261114-r1/services/shared/release-manifest.json --expected-sha256 7ff0a015656f9f4547cf18757067cceda9b1468483c2cbe9919949502e9862cd --bundle /home/ubuntu/line-game/.deploy-artifacts/geometric-space-release-20261114-r1/services/shared --previous-run /home/ubuntu/line-game/.deploy-artifacts/geometric-shared-20261114-r1-activate --run-dir /home/ubuntu/line-game/.deploy-artifacts/geometric-shared-20261114-r1-rollback-r1 --execute

sudo python3 -B /home/ubuntu/line-game/.deploy-artifacts/geometric-space-release-20261114-r1/services/tools/activate_geometric_service_release.py collector --manifest /home/ubuntu/line-game/.deploy-artifacts/geometric-space-release-20261114-r1/services/collector/rollback-bundle/manifest.json --manifest-sha256 554a470bc546196cfe1b98f3ae2dc6a0189afd6b2ea4a06efcca19f56ec72be6 --bundle /home/ubuntu/line-game/.deploy-artifacts/geometric-space-release-20261114-r1/services/collector/rollback-bundle --run-dir /home/ubuntu/line-game/.deploy-artifacts/geometric-collector-20261114-r1/rollback-r1 --execute
```

## 复核入口

```text
C:/Users/zcz/anaconda3/python.exe -m pytest web/tests/test_geometric_service_release.py web/tests/test_ranked_predecessor_bridge.py web/tests/test_ranked_predecessor_r4_bridge.py web/tests/test_frontend_release_packaging.py web/tests/test_legacy_worker_routing.py -q
python web/tools/verify_frontend_release.py --bundle working/tmp/geometric-space-release-20261114/web/bundle-r1 --request-timeout 60
node web/tools/verify-geometric-space-public-browser.mjs --manifest working/tmp/geometric-space-release-20261114/web/bundle-r1/release-manifest.json --output working/tmp/geometric-space-release-20261114/web/public-browser-r3
python web/tools/verify_geometric_service_release.py --shared working/tmp/geometric-space-release-20261114/web/services-r1/shared/service --collector working/tmp/geometric-space-release-20261114/web/services-r1/collector --output working/tmp/geometric-space-release-20261114/web/services-r1/core-verification.json
```
