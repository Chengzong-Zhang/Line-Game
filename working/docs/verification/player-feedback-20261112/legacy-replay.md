# 历史普通棋谱连接规则兼容

## 复现与历史定位

匿名服务器代表样本 `server-protocol-1` 为 schema 1、三人、边长 10、`territory-v2` 普通三角棋盘，共 77 个事件。原始记录保存在忽略目录 `working/tmp/player-feedback-20261112/server/replays.json`，版本控制仅保留派生固定反例。

同一原始文档在任务基线 `ba666b1b` 与较新历史快照 `8c0e427b` 均于第 38 步出现动作后状态承诺漂移，在 `5b2fcb36` 的历史规则实现完整通过。检查调用链后，差异落在切断后是否为其他玩家重建连接。旧实现只重新爬取行动方，新实现额外重建其他玩家。隔离探针限制当前实现的非行动方爬取后，原始 77 步连同效果、事件链、终局及文档承诺全部通过。

固定棋盘与行动序列前缀，经 180 次删除探针缩减为 29 个事件，首个差异在第 29 步。版本控制固定反例为 `web/web前端/tests/fixtures/replay-legacy-actor-crawl-v1.json`，28,905 bytes。该反例保留历史规则产生的完整合法承诺，可由现有严格校验重跑。

## 兼容路径

- 新普通棋谱在 `engineBuild.connectionRulesVersion` 显式记录 `all-player-crawl-v2`。未知声明拒绝，显式当前版本沿当前规则校验。
- 未声明连接版本的旧 Web schema 1 先做当前规则校验。仅 `territory-v1/v2`、旧 build 身份、双人或三人默认三角起点及完整 SHA-256 文档承诺可进入历史候选。新根规则、显式顺序或保护配置保持其现有校验入口。
- 历史候选只有在当前规则产生动作后状态或效果漂移时启用 `actor-only-crawl-v1`。候选引擎从初态独立重放，继续核验行动方、每步前后状态、回合数、效果、事件链、终局及完整文档哈希。
- 返回的连接版本元数据独立于原始导入文档，原文档及其全部承诺保留。验证通过后，控制器在候选引擎与 `replayBatch` 事务中安装同一历史适配器，检查点身份包含连接版本。
- 历史适配器限有文档身份的本地只读复盘。退出后精确恢复当前对局，新局和后续当前棋谱使用当前连接规则。
- Web 显示历史规则说明，并禁用和直接拦截 AI 分析。小游戏导入遇到该历史连接变体返回稳定错误 `REPLAY_LEGACY_CONNECTION_WEB_ONLY`，中英文提示转到网页只读复盘。

## 实际验证

以下命令在最终历史兼容源码上通过。

```powershell
node --unhandled-rejections=strict web/web前端/tests/verify-legacy-replay-compatibility-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-legacy-replay-ui-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-legacy-replay-ui-feedback.mjs working/tmp/player-feedback-20261112/server/replays.json
node --unhandled-rejections=strict web/web前端/tests/verify-replay-codec.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-replay-processing-feedback.mjs
```

严格回归覆盖修改初态、动作后状态、效果、事件哈希和文档哈希，缺失文档哈希，以及重新封装公开哈希后的错误行动方、错误效果、错误终局和伪造显式当前版本。所有修改均被拒绝。

生产 `App.setup` 与真实控制器路径使用受控 Vue、Canvas、存储和 Worker 边界。派生 29 步反例与原始 77 步文档均覆盖导入、首尾和回跳、关键第 37/38 步、完整状态哈希、同文档不同连接版本缓存隔离、AI 零 Worker 派发、当前存档保护、退出精确恢复、实时模式拒绝历史标记和新局当前规则。

本记录覆盖 Node 中的生产逻辑验收。浏览器交互验收与小游戏兼容构建的最终结果由主控集成报告绑定。小游戏回归入口为 `node --test wechat/minigame/tests/replay-legacy-web-only-feedback.test.mjs`。

## 发布依赖

新的普通导出文档带有显式连接版本。未来发布前应同步部署使用同源 `ReplayCodec.js` 的贡献校验程序，因为现有贡献校验会按权威实现重建并比较完整文档。此任务保留权威重建与承诺比较，服务器变更由主控按既有授权和发布范围处理。
