# Web 最终集成回归

核验时间为 2026-11-13T09:04:39.967Z。107 条 verify 功能脚本通过，另有 1 个启动探针通过。4 个带输入或宿主依赖的入口在本次无参矩阵中未验收。

原始矩阵共 112 次调用，首次 99 通过、13 失败。测试修复与串行复跑保留每次尝试，原始输出存于 ignored working/tmp/player-feedback-20261112/web-final-logs/。紧凑逐项命令、exit、耗时和诊断见 [web-final-validation.json](web-final-validation.json)。

## 首轮失败与最终状态

| 脚本 | 首轮归因 | 最终状态 |
| --- | --- | --- |
| measure-replay-feedback-20261112.mjs | 入口条件未满足 | 直接入口未验收 |
| player-feedback-startup-worker-20261112.mjs | 入口条件未满足 | 直接入口未验收 |
| verify-starting-point-session.mjs | 测试夹具或加载器过时 | PASS / exit 0 / 0.832 s |
| verify-latest-moves-automatic.mjs | 测试夹具或加载器过时 | PASS / exit 0 / 2.428 s |
| verify-territory-v3-hard-worker.mjs | 入口条件未满足 | 直接入口未验收 |
| verify-hexagon-engine.mjs | 测试夹具或加载器过时 | PASS / exit 0 / 2.304 s |
| verify-turn-order-setup.mjs | 本地依赖缺失 | PASS / exit 0 / 0.768 s |
| verify-online-start-undo.mjs | 测试夹具或加载器过时 | PASS / exit 0 / 0.333 s |
| verify-shared-service-responses.mjs | 入口条件未满足 | 直接入口未验收 |
| verify-multiplayer-standard-defense.mjs | 并发负载触发现有时限分支 | PASS / exit 0 / 4.842 s |
| verify-worker-terminal-winning-pass.mjs | 测试夹具或加载器过时 | PASS / exit 0 / 1.070 s |
| verify-ai-search-15.mjs | 测试夹具或加载器过时 | PASS / exit 0 / 4.316 s |
| verify-topology-online-app-entry-v1.mjs | 测试夹具或加载器过时 | PASS / exit 0 / 0.151 s |

## 测试修复与独立核对

- 六席 D6 测试使用实际 activePlayers，保留 6×2 对称、AI 合法性与完整状态恢复断言。
- 15×15 搜索加载真实 RootModeSearch 依赖，精确排名、22 次合法扫描、0 次推演快照和异常恢复均通过。
- 起点会话 mock 执行复盘 yield 与 nextTick 回调，2–6 人两种形状的预览、开局、重开、刷新及旧 AI 结果拒收断言通过。nextTick 修复由 root 编写，replay_performance 独立复核并复跑。
- 最新落子测试保留 28 次非法回放/提交前回滚检查，并新增 14 次绘制异常后提交成功与标记清空检查。共覆盖 430 次操作、269 次自动 PASS、25 次认输。
- Vue 测试通过现有环境变量钩子使用真实 Vue 3.5.44，与移动端、桌面端锁定版本及完整性一致。依赖存于 ignored 临时目录，来源见 [vue-test-dependency.json](vue-test-dependency.json)。
- 标准防守原样空闲串行通过 16 个案例。首次并发运行的 preserved-deadline 路径按负载敏感结果记录。

[原源码清单](source-manifest-final.json)共 85 项，最终独立字节数与 SHA-256 核对零差异，清单 hash 为 e428ab8c31bfdec4c174834c9f2ec4adc32297698426fee64c22dd9eda24cbcc。本轮旧测试修复的前后 hash 单列于 [补充测试清单](web-supplemental-test-hashes.json)。

## 验收范围

本次覆盖复盘、恢复、起点、规则、多人攻防、PASS、Worker、本地会话与联机协调相关 Node 入口。原矩阵附带的启动探针结果保留为运行证据。性能正文使用独立空闲运行取得的 [Node 最终计时](startup-node-final.json) 与 [浏览器最终计时](startup-browser-final.json)。浏览器、微信宿主、真机与线上状态由各自收据描述。
