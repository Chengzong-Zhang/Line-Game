# Web 与服务发布准备

本计划基于候选 `9472c4a6` 后的服务兼容修订和已核验的线上基线。前端原谱处理、v5 与 Mini 修订由各作者完成后，主控以最终新提交重建正式包。远端切换由主控统一执行。

## 当前线上身份

| 组件 | 现场结果 |
| --- | --- |
| Web | `web-alignment-20261031-local`，token `20261031-alignment-local`，完整 tree `157dd306ffd6ad47824167d463c6c20e039a328f0e1e203862de0f247955864a`，257 个声明文件均匹配，另保留 9 个历史文件 |
| Collector | 231 文件完整匹配 `collector-turn-order-plan-20261030-a/candidate-r3/manifest.json`，manifest `8afb8f4a89073002b69c65e2844232f3c1a7d70f9dea1b3e94e983ba7f222d4f`，协议 1–4 启用 |
| Shared | `wechat-service-all-20261030-r4`，594 文件完整匹配 manifest `d756e423ec1ada529b36bd146213f6d6d84253d99b1669e3a2ab210e63abdfaa`，schema 6、账户/profile、密码登录、ladder-v3 与拓扑能力保持 |
| Nginx | `/etc/nginx/conf.d/lifeline.conf`，SHA-256 `4672066678b5d9039a631784ca0911a3e9833ed90fb6f01c014ee06b9d354c33`，54 根模块 × 两个旧 token 精确映射到冻结 Worker |
| Legacy Web | `server.py` 与 `f975bfc1^` 精确相同，当前版本追加 16 行行动顺序校验/透传。`board_validation.py` 文本一致，字节差异来自换行。两项 bot bridge/runtime 及 `online_bots.py` 相同。`generate_online_roots.mjs` 线上原先缺失 |

数据库身份为 shared `64514/1053174`、collector `64514/1179987`、legacy `64514/685015`，依次为 device/inode。legacy 实际数据库配置与 `/tmp/line-game/game.db` 一致。三服务与 Nginx 均 running，公网证书校验下三个状态入口正常。[完整基线摘要](site-baseline.json) · [公网状态](public-health-before.json)

旧 146 文件 collector 和 266 文件 shared 的发布工具钉住更早基线。本轮工具以现场完整匹配的 231/594 清单重建合法计划，保留原始事务、进程、环境、unit、数据库 inode、writer、源码完整性及原子交换门禁。

## 兼容与依赖

- 新 Web 普通导出声明 `all-player-crawl-v2`。Collector 同步对应规则与 Codec 后，精确支持旧无声明且当前语义全链验证成功的贡献。旧文档仅剥除新增元数据差异并重新计算完整承诺后全等比较，保留原始文档。未知声明、错误效果、行动方、终局及历史 actor-only 变体继续拒绝。
- Shared 包保留完整 r4 与 r6 前代，分别绑定实际 Node 指纹 `6e8f99d6e218a33c6363d1efe1ee827954da269eee3854d61bfdc846946cf331` 与 `4d36330909bacc0f2e69657da168b01194a617536d8589048b45c26de013ab6a`。已有 ranked 房间继续使用其承诺的旧验证器，新局使用新运行时。
- Shared 代码回滚在静止数据库边界复核匿名计数。兼容旧行动顺序及 r4/r6 房间，阻止活跃新 movement、新 runtime 和未知房间。终局历史与过期记录分别处理。
- Web 以 snapshot 模式递归 stamp 新 token `20261113-player-feedback-r1`，新请求绕过两个旧 token 的 54 模块映射。冻结 Worker 及其模型资产保留完整前代身份。
- Legacy 采用四个已有文件加一个明确新增文件的事务。新增 roots 工具的基线为不存在，回滚仅移除仍精确匹配本次哈希的新增文件，出现并发修改时停止。

## 本地正式包命令

以下命令在最终源码提交完成后，从候选根目录执行，输出目录使用新的空路径。

```powershell
$releasePython = 'C:/Users/zcz/anaconda3/python.exe'
& $releasePython web/tools/prepare_frontend_release.py --release-id web-player-feedback-20261113-r1 --asset-version 20261113-player-feedback-r1 --predecessor-manifest web/web前端/frozen-workers/web-topology-fix-20261030-r2/predecessor-release-manifest.json --predecessor-sha256 376e599578f59e2dc96b625749f694173a596e2621969a03076f5425ed5579f5 --frozen-worker-snapshot web/web前端/frozen-workers/web-topology-fix-20261030-r2 --output working/tmp/player-feedback-release-20261113/web-final-r1
& $releasePython web/tools/prepare_player_feedback_service_release.py --capture working/tmp/player-feedback-release-20261113/verified-service-sources.json --rollback-fixtures working/tmp/player-feedback-release-20261113/collector-rollback-fixtures.json --legacy-baseline working/tmp/player-feedback-release-20261113/legacy-source-baseline.json --shared-release-id wechat-service-all-20261113-r1 --output working/tmp/player-feedback-release-20261113/services-final-r1
$serviceReceipt = Get-Content working/tmp/player-feedback-release-20261113/services-final-r1/preparation.json -Raw | ConvertFrom-Json
& $releasePython web/tools/verify_player_feedback_service_release.py --bundle working/tmp/player-feedback-release-20261113/services-final-r1 --shared-sha256 $serviceReceipt.shared.manifestSha256 --collector-sha256 $serviceReceipt.collector.manifestSha256 --legacy-sha256 $serviceReceipt.legacy.manifestSha256 --archive
```

服务包只收录 `collector/`、`shared/`、`legacy/`、`tools/` 和紧凑收据。原始源捕获与准备副本留在本地忽略目录。上传前记录 `services.zip` 与 `frontend-overlay.zip` 的 SHA-256。远端在全新 `.deploy-artifacts/player-feedback-release-20261113-r1/` 解包并复核归档哈希，`S` 指向解包后的服务包目录，`W` 指向 Web 包目录。下列 `C_SHA`、`S_SHA`、`L_SHA`、`WEB_ZIP_SHA` 均取最终本次收据。

## 远端预检与切换命令

下面是 Linux 侧命令模板，`R` 为 `/home/ubuntu/line-game/.deploy-artifacts/player-feedback-release-20261113-r1`，`S` 为 `$R/services`，`W` 为 `$R/web`。

```bash
sudo -n python3 "$S/tools/activate_player_feedback_service_release.py" collector --manifest "$S/collector/manifest.json" --manifest-sha256 "$C_SHA" --bundle "$S/collector" --run-dir "$R/collector-preflight" --check-only
sudo -n python3 "$S/tools/activate_player_feedback_service_release.py" shared preflight --manifest "$S/shared/release-manifest.json" --expected-sha256 "$S_SHA" --bundle "$S/shared" --run-dir /home/ubuntu/line-game/.deploy-artifacts/wechat-service-all-20261113-r1-preflight
sudo -n python3 "$S/tools/activate_legacy_player_feedback_release.py" --manifest "$S/legacy/manifest.json" --manifest-sha256 "$L_SHA" --payload "$S/legacy" --run-dir "$R/legacy-preflight" --frontend "$S/legacy/frontend" --node /home/ubuntu/line-game/.deploy-artifacts/wechat-service-20261021/runtime/node --check-only
sudo -n python3 "$S/tools/atomic_frontend_release.py" prepare --release-id web-player-feedback-20261113-r1 --archive "$W/frontend-overlay.zip" --archive-sha256 "$WEB_ZIP_SHA" --expected-live-tree 157dd306ffd6ad47824167d463c6c20e039a328f0e1e203862de0f247955864a
```

预检与激活使用各自新的 run-dir。Collector 和 Shared 先完成受保护的服务更新与状态核验，再切 Web。

```bash
sudo -n python3 "$S/tools/activate_player_feedback_service_release.py" collector --manifest "$S/collector/manifest.json" --manifest-sha256 "$C_SHA" --bundle "$S/collector" --run-dir "$R/collector-activate" --execute
sudo -n python3 "$S/tools/activate_player_feedback_service_release.py" shared activate --manifest "$S/shared/release-manifest.json" --expected-sha256 "$S_SHA" --bundle "$S/shared" --run-dir /home/ubuntu/line-game/.deploy-artifacts/wechat-service-all-20261113-r1-activate --execute
```

Legacy 切换使用下面的入口排空窗口。执行脚本由主控保管，`EXIT` 的恢复分支核对当前配置哈希，出现其他配置写入时保留现场并停止覆盖。

```bash
DRAIN="$R/legacy-ws-drain"
cleanup() {
  code=$?
  if [ -f "$DRAIN/drain.json" ]; then
    sudo -n python3 "$S/tools/legacy_websocket_drain.py" restore --run-dir "$DRAIN" || exit 90
  fi
  exit "$code"
}
trap cleanup EXIT
trap 'exit 130' HUP INT TERM
sudo -n python3 "$S/tools/legacy_websocket_drain.py" pause --run-dir "$DRAIN"
sudo -n python3 "$S/tools/legacy_websocket_drain.py" connections
sudo -n python3 "$S/tools/activate_legacy_player_feedback_release.py" --manifest "$S/legacy/manifest.json" --manifest-sha256 "$L_SHA" --payload "$S/legacy" --run-dir "$R/legacy-activate" --frontend "$S/legacy/frontend" --node /home/ubuntu/line-game/.deploy-artifacts/wechat-service-20261021/runtime/node --drain-run "$DRAIN" --execute
```

该命令在 `active8000` 为零时停止服务。入口暂停作用于 `/ws` 的 WebSocket upgrade，HTTP 与 Shared 8006 保留。连接检查通过 Linux SOCK_DIAG 读取 TCP_INFO 的显式 64 位收发字节计数。只有公网来源且两个完整计数字段均为零的空连接会计入 `inertPublicTcp`。Loopback、非零字节、缺失计数或解析不明均保留为活跃阻断，消息截断和内核错误也会停止检查。

现场只读核验得到 15 条公网空连接、0 活跃和 0 未知计数。额外打开一个只读 health HTTP 请求时，统计变为 16 条、1 活跃、15 公网空连接，该请求关闭后恢复原值。激活在停止前复核并记录匿名统计。旧服务的临时断线房间由内存保留 300 秒，当前服务没有公开房间计数入口，该范围在切换收据中保留。[连接核验记录](legacy-connection-gate.json)

恢复入口并核验 Nginx 后，执行 Web 原子交换及公网完整资源核验。

```bash
sudo -n python3 "$S/tools/atomic_frontend_release.py" activate --release-id web-player-feedback-20261113-r1
```

```powershell
& $releasePython web/tools/verify_frontend_release.py --bundle working/tmp/player-feedback-release-20261113/web-final-r1
```

## 回滚与数据边界

- Web 使用同一 `atomic_frontend_release.py rollback --release-id web-player-feedback-20261113-r1`，完整校验 active/rollback 树后交换。旧树支持原有 movement 版本，发布后产生的 v5 本地存档读取仍依赖本轮规则模块，故故障恢复需保留对应读取能力。
- Shared 使用 `shared rollback`，沿原 manifest、bundle、新 run-dir 和 `--previous-run /home/ubuntu/line-game/.deploy-artifacts/wechat-service-all-20261113-r1-activate --execute`。回滚前和最后交换前均复核活跃规则/runtime/未知记录，回退代码使用保留的完整 r4 树。
- Collector 使用 `collector/rollback-bundle` 中的反向 manifest 与独立新 run-dir 运行相同 collector 事务。反向包携带原 8afb 版本的六份合成固定输入，保持旧服务预检可执行。
- Legacy 使用 `legacy-activate/rollback-manifest.json` 和对应 `rollback-payload`，新 run-dir 与新的 `/ws` 排空窗口运行同一五文件工具。反向事务能恢复“原先不存在”的 roots 文件状态，保留所有 DB 行。
- Shared/Collector 预检采用合成数据与原 DB 身份检查。Legacy 原有工具在停写后保留一份受限的远端 SQLite 调查备份，代码回滚持续使用当前数据库。备份、环境、凭据及用户记录留在既有受控位置。

回滚的 Linux 命令如下。`C_BACK_SHA` 取正式准备收据的 `collector.rollbackManifestSha256`，`L_BACK_SHA` 取实际 Legacy 激活收据，`DRAIN_BACK` 为一个新排空目录，沿前文同一 `EXIT` 恢复流程执行。

```bash
sudo -n python3 "$S/tools/atomic_frontend_release.py" rollback --release-id web-player-feedback-20261113-r1
sudo -n python3 "$S/tools/activate_player_feedback_service_release.py" shared rollback --manifest "$S/shared/release-manifest.json" --expected-sha256 "$S_SHA" --bundle "$S/shared" --run-dir /home/ubuntu/line-game/.deploy-artifacts/wechat-service-all-20261113-r1-rollback --previous-run /home/ubuntu/line-game/.deploy-artifacts/wechat-service-all-20261113-r1-activate --execute
sudo -n python3 "$S/tools/activate_player_feedback_service_release.py" collector --manifest "$S/collector/rollback-bundle/manifest.json" --manifest-sha256 "$C_BACK_SHA" --bundle "$S/collector/rollback-bundle" --run-dir "$R/collector-rollback" --execute
sudo -n python3 "$S/tools/activate_legacy_player_feedback_release.py" --manifest "$R/legacy-activate/rollback-manifest.json" --manifest-sha256 "$L_BACK_SHA" --payload "$R/legacy-activate/rollback-payload" --run-dir "$R/legacy-rollback" --frontend "$S/legacy/frontend" --node /home/ubuntu/line-game/.deploy-artifacts/wechat-service-20261021/runtime/node --drain-run "$DRAIN_BACK" --execute
```

当前正式归档和远端预检结果待最终源码冻结后补入。本轮远端操作记录为只读服务、源码、状态、schema 与匿名计数核查。
