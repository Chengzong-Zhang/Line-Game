# 玩家反馈修复与发布记录

2026-11-13 的官网与三项后端已激活。微信小游戏 0.14.4 于北京时间 21:19:34 通过官方工具上传成功，同一候选于 21:21:04 生成官方预览码。体验版配置、真机验收、提审和公开发布待完成。

## 当前发布状态

| 目标 | 本次结果 | 证据 |
| --- | --- | --- |
| 官网 | `web-player-feedback-20261113-r1` 原子切换完成，266 个公开资源逐项哈希及健康检查通过 | [公开资源核验](web-public-after.json) |
| Collector | 243 个文件精确匹配，`ACTIVATED_COLLECTOR_UNIFIED_RELEASE` | [独立服务核验](deployment-server-after.json) |
| Shared | 1,191 个文件精确匹配，`ACTIVATED_SERVICE_RELEASE`，保留完整 r4/r6 对局运行时路由 | [独立服务核验](deployment-server-after.json) |
| Legacy | 五个文件精确匹配，`ACTIVATED_LEGACY_FIVE_FILE_RELEASE` | [独立服务核验](deployment-server-after.json) |
| 微信开发版 | 0.14.4、robot 2，`CODE_UPLOADED_EXPERIENCE_NOT_CONFIGURED` | [官方上传回执](wechat-upload-final.json) |
| 微信预览 | 同一候选生成预览码，`PREVIEW_GENERATED_NOT_DEVICE_VERIFIED` | [官方预览回执](wechat-preview-final.json) |
| 微信体验版、真机、审核、公开 | 待完成 | [最终渠道摘要](wechat-final-transfer.json) |

服务独立核验还确认三项数据库的 device/inode 与基线一致、运行进程配置路径匹配、四项服务正常运行。Nginx 恢复原配置，两项临时排空定时器均为 inactive，两个排空回执均记录入口恢复。Legacy 首次切换的包装脚本遇到权限错误，恢复入口后使用新的排空窗口重试成功，原失败材料保留在本地。

## 最终微信候选

- 候选为 `0.14.4-6540655cae92-jtg3pc`，在线服务为 `https://lifelinegame.cn`，基础库为 `3.17.4`。
- 冻结候选回执 SHA-256 为 `949d8a4a40d04c40ce4760b6638252d58b329bedc2686188a8eaec8eac310bff`。
- 构建清单 SHA-256 为 `6540655cae92d1f58e3ca10653f02376ef941f12382704127247907d7444c3d0`。
- 35 个候选文件共 20,694,790 字节，主包 2,540,974 字节。官方返回的压缩后主包为 1,888,468 字节，全包为 20,042,362 字节。
- 上传和预览的输入文件清单完全一致。上传后的冻结候选再次逐项校验长度与哈希通过，独立审查另核对上传副本 35/35 文件一致。

本次使用官方 `miniprogram-ci 2.1.31` 和仓库 `wechat/ci/transfer.mjs`。用户要求继续上传后的全部操作通过命令行与文件核验完成。之前的 20003 失败回执保留在本地，本次官方成功回执确认上传已完成。[候选完整记录](wechat-final-candidate.json) [渠道摘要](wechat-final-transfer.json)

预览二维码文件保存在本地忽略目录 `working/local_artifacts/player-feedback-release-20261113/wechat-transfers/preview-0.14.4-2z1Ao3/preview-qr.jpg`，其 SHA-256 为 `bdeb6d5bac33557a9d1bfcba9487d6211a5731bc1844388a4eb6348c53e1ba60`。

本目录早期的 `wechat-online-candidate.json`、r1 准备记录及历史失败收据继续保留。最终微信候选与上传结果以 `wechat-final-*`、`wechat-upload-final.json` 和 `wechat-preview-final.json` 为准，最终后端 manifest 取 r2 准备记录与实际激活核验。

## 验证与剩余范围

- Web 全量入口回归为 112/112，四项依赖历史输入或特定宿主的入口在原收据中逐项列明。Mini 最终生产构建及 123 个测试文件共 772/772 通过，32 项绑定生产源码在构建和测试前后字节一致。[Web 回归](web-full-regression.json) [Mini 回归](mini-final-regression.json)
- 新局采用 `simple-rays-v5`，修复己方完整长线上的合法插入，旧 v1–v4 棋谱按其版本恢复。现行领土计分保留，连接及边界解释已补充。[长线插入规则](v5-own-line-insertion.md)
- 玩家两份原谱经过严格导入、原文导出及跳步状态校验。Mini 实测使用生产 App 与真实 Node Worker，平台与 Canvas 为测试替身。151 步原谱首次校验仍约 61.7 秒，75 步随机跳转约 7.9 秒，最大主线程心跳间隔为 159 ms。[原谱闭环与耗时](mini-app-replay-actual-files.md)
- AI 本轮完成单次回应下的防切增强。原谱局部 B26 最坏分差由 -56 改善至 -45，B38 仍为 -58，实际完成 Minimax 深度仍为 1。更高层攻防与整体强度验收待完成。[防切验证](F09-defensive-candidate.md)
- 微信真实宿主、真机与实际账号联机验收待完成。后续体验版、审核及公开发布需对应渠道回执。

2026-11-12 的原交付证据保持冻结，本页记录后续修复、实际服务激活与本轮成功上传。
