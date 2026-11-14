# 服务兼容路由独立发布复核

2026-11-14，本席受主控指派只读审查几何界面候选所需的 v6 服务依赖和第三条旧排位局路由。唯一服务执行者为 `/root/web_activation`。源码工作树为 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`，基线 HEAD 为 `beea1ab881d514c4c57c12af058aca2d2c19a9fe`。

## 结论

当前审查范围内未发现发布阻断问题。完整候选、本地实际 Node 验证器和回滚兼容检查均通过，可以继续对应候选的远端隔离暂存、精确哈希复验、既有预检和原子发布事务。远端服务实际切换及切换后数据库身份、健康、源码和公开资源结果由执行者的发布回执确认。

## 必要增量与候选

`web/web后端/wechat_online.py` 的应用改动仅为八行固定日期路由，包括三个固定常量和一个分支。另审查以下本次工具。

- `web/tools/prepare_geometric_service_release.py`
- `web/tools/activate_geometric_service_release.py`
- `web/tools/geometric_service_rollback_scan.py`
- `web/tools/verify_geometric_service_release.py`

服务候选目录为 `working/tmp/geometric-space-release-20261114/web/services-r1/`。Shared 候选保留原有 1,191 个文件，更新 10 个规则 JS 与上述路由 Python，新增 1,192 个文件保存完整 2026-11-13 前序树及其清单，共 2,383 个运行文件。Collector 候选共 243 个文件，仅更新四个同源 Web 规则 JS，后端与数据库逻辑保持其原字节。

| 清单 | SHA-256 |
| --- | --- |
| shared/release-manifest.json | `7ff0a015656f9f4547cf18757067cceda9b1468483c2cbe9919949502e9862cd` |
| collector/manifest.json | `137a9c8ded08eee6bc38be884e351005ffedafaf7f16b38e03a25407bf2f3ad3` |
| collector/rollback-bundle/manifest.json | `554a470bc546196cfe1b98f3ae2dc6a0189afd6b2ea4a06efcca19f56ec72be6` |
| 候选 wechat_online.py | `7cba5fe41ee1e5303485dd1e83971c429add1842d8021f679f17d472c1e16c69` |

本席独立调用新工具的清单校验，再用底层完整 `tree` 逐文件比较 Shared、Collector 和 Collector 逆向包。全部清单与实际字节相等。Shared 中嵌套的 1,191 项 Nov13 前序文件也与其已激活清单逐项相等。允许改动清单、固定前序清单、额外文件检查、路径检查和站点设置均通过。

## 三条旧路线及当前路线

| 已保存排位局 | 固定目录 | 实算运行指纹 |
| --- | --- | --- |
| r4 | `ranked-predecessor-r4/service` | `6e8f99d6e218a33c6363d1efe1ee827954da269eee3854d61bfdc846946cf331` |
| r6 | `ranked-predecessor-r6/service` | `4d36330909bacc0f2e69657da168b01194a617536d8589048b45c26de013ab6a` |
| 2026-11-13 | `ranked-predecessor-20261113/service` | `02fa411013b297d1712dc745a02b9b6909892ac296df00e636e008d89515e568` |

三条路线分别要求原固定 manifest SHA、release ID、完整文件数量和全树 SHA。目录由常量分支选择，客户端运行指纹不能构造目录路径。既有 r4/r6 常量与分支保留原值。新增 Nov13 清单固定 SHA 为 `e768e4090285706763a32c74f5f7f705fc2a6fa25e440b9ed70804426f69b418`，与上一实际激活记录吻合。

旧排位房间沿其持久化 `rankedContext.runtime` 路由。恢复、状态校验、行动和 AI 均继续传递该约束。新 `ranked_setup` 使用当前验证器，实测指纹为 `2ac7f22aa48075d5f0ea72a6fff3dd0cd1f6abbe8003c9e4d9cf6b5b6ffd56d0`。未知运行指纹经当前 Node 校验返回 409，缺失旧树也保留原当前运行指纹守卫。全部运行来源经严格匹配后执行。

本席独立重跑实际候选的验证脚本，三个固定前序均完成真实 Node `STATE` 与 greedy AI 行动，AI 后行动方与状态承诺符合预期。新排位创建绑定当前指纹。当前 v6 Shared 初始状态、权威落子、完整终局重放及 Collector v6 棋谱消费通过。

```text
C:/Users/zcz/anaconda3/python.exe -B web/tools/verify_geometric_service_release.py --shared working/tmp/geometric-space-release-20261114/web/services-r1/shared/service --collector working/tmp/geometric-space-release-20261114/web/services-r1/collector --output working/tmp/geometric-space-release-20261114/web/independent-service-runtime.json
```

退出 0，状态为 `PASS_THREE_PREDECESSORS_CURRENT_RANKED_AND_V6_CORE`。脚本从候选 Python AST 提取实际路由与验证函数，使用真实 Node 可执行程序和合成局面，未初始化生产服务或生产数据库。

## 损坏与回滚检查

本席在临时目录用新增日期路由的实际 AST 独立构造六个固定清单夹具。完整夹具精确路由通过，资产变化、额外文件、缺失验证器、清单变化、硬链接均返回 `AI_VERSION_CHANGED` 409。`../ranked-predecessor-20261113` 没有匹配路线。现有 r4/r6 回归另为 17 passed、1 skipped，跳过项为当前 Windows 无法创建的符号链接夹具。

```text
C:/Users/zcz/anaconda3/python.exe -m pytest -q web/tests/test_ranked_predecessor_bridge.py web/tests/test_ranked_predecessor_r4_bridge.py
```

独立内存 SQLite 检查覆盖 12 个回滚案例。普通局 v1–v5 兼容，普通活动局 v6 和 pendingSettings v6 被阻止。r4、r6、Nov13 运行指纹的旧排位局兼容，当前新指纹和未知指纹被阻止。该 scanner 使用只读数据库连接、query_only 与事务，输出聚合数量。重复字段、未知房间形状和未知设置沿既有保守检查处理。

新激活适配器复用既有停止服务、写者检查、目录原子交换、持久事务收据、失败恢复和数据库身份检查。手动回退与失败自动恢复均在最后静止边界运行同一个新回滚检查。已有当前新规则活动局时禁止退到 Nov13 代码。失败后保留一致代码树与可调查事务状态。Collector 逆向包另绑定前向清单、原前序清单和完整逆向字节。

Shared 站点与上一固定清单完全相同，数据库路径 `/var/lib/lifeline-wechat/wechat.sqlite3`、device `64514`、inode `1053174` 随固定前序身份约束。新增准备、预检及适配器继续使用原位数据库，服务包仅包含源码、完整运行依赖、清单、合成探针及工具。本次本地独立检查没有访问生产数据库。

源码与候选检查完成后，本席已将允许继续的结论通知主控和唯一执行者。上线状态需结合随后实际远端收据。
