# Mini 最终完整产品回归

2026-11-13 在候选工作树的 `wechat/minigame` 使用 Node v22.22.3 运行全部 118 个 `.test.mjs`。PowerShell 文件枚举后将各路径逐项传入 Node，保留并发 2 和每项 180000ms 超时。最终完整运行 747 项全部通过，退出码 0，fail、skipped、cancelled 均为 0。

```powershell
node --test --test-concurrency=2 --test-timeout=180000 tests/*.test.mjs
```

| 运行 | pass | fail | skipped | 退出码 | Node 报告耗时 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 初次完整 118 文件 | 744 | 3 | 0 | 1 | 219601.57ms |
| 两文件定向复跑 | 10 | 0 | 0 | 0 | 15966.04ms |
| 最终完整 118 文件 | 747 | 0 | 0 | 0 | 233108.59ms |

## 原失败与修正

- `multiplayer-rules-codec.test.mjs` 两例直接比较旧导出整文档哈希。新增显式连接版本后，仅文档承诺变化，事件链与最终规则状态承诺一致。测试先核验当前显式字段及当前完整哈希，再仅移除该字段并重算投影哈希，完整对照原冻结文档。原始冻结文档还逐份做实际导入验证。三份冻结 fixture 的 SHA-256 均保持原值，302 个规则/快照检查点及效果、终局验证继续通过。
- `service-package.test.mjs` 初次失败为本地缺少 manifest 绑定的 `multiplayer-ultimate-v1.f32`。主控从既有本地来源补齐并核验 SHA-256 与 252684 bytes，收据为 `local-service-model-asset.json`。复跑覆盖隔离服务依赖、原生校验、额外文件、篡改、来源漂移与链接边界。

定向命令如下。

```powershell
node --test --test-concurrency=2 --test-timeout=180000 tests/multiplayer-rules-codec.test.mjs tests/service-package.test.mjs
```

`root` 和 `replay_performance` 独立只读审阅了测试投影补丁，确认当前与历史文档承诺、事件和终态检查完整。测试身份另存 [补充测试哈希](native-supplemental-test-hashes.json)，产品身份绑定既有 `source-manifest-final.json`。

## 收据范围

紧凑汇总见 [native-final-validation.json](native-final-validation.json)。原始三次 JSON 与 TAP 日志保存在本地忽略目录 `working/tmp/player-feedback-20261112/`，分别使用 `native-initial-run`、`native-supplemental-run`、`native-final-run` 文件前缀。初次失败详情另保留于 `native-stale-document-hash-before.json`。

本报告覆盖 Node 中的原生产品套件。微信开发者工具、实际宿主及设备验收按各自记录追踪。
