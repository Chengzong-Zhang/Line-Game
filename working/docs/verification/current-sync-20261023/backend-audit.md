# 当前网页 / 微信小游戏同步：后端审计

本审计只读取当前两个工作区、既有冻结发布证据、公开 GET 接口，并在本地隔离副本运行验证。没有 SSH 连接、生产写入、停服、数据库读取或训练。真实 Linux 站点绑定与激活由主发布任务执行。

## 本次必须做的后端同步

| 组件 | 当前依据 | 应执行的最小同步 |
| --- | --- | --- |
| 独立棋谱接收服务 `lifeline-training-contributions.service` | 本次公网 GET 仍只公布 `anonymous-replay-training-v1`；0.12.1 会发送 v2，旧端不接收 | 激活小游戏工作区已准备的 `wechat-contribution-deploy-20261023-0121-02` 九文件服务包，完整保留 v1，新增隔离 `inbox_v2` |
| 微信联机资料服务 `lifeline-wechat.service` | 最新资料服务部署证据为 schema3、`accountProfile: true`、51 文件，独立引擎 `9d88e271…`；不是较早 reconnection-r3 的 `4678601…` | 在现场 cwd 的服务目录中仅替换 `web/web前端/GameEngine.js` 为 `469b9c…`；保持其余 50 文件、资料服务、协议和数据库 |
| 主网页服务及其 Node 校验器 | 当前主仓 `server.py` 与已部署多人包源内容相同，差别仅 CRLF→LF；`online_bots.py`、`online_bot_bridge.mjs`、现有 v1 Node validator 相同 | 无新的主 Python 服务语义改动需要覆盖。网页静态资源由前端发布包更新；主服务的 Node bridge 按相对路径读取网页引擎，因而随网页包得到新引擎 |

主仓贡献 Python 相比初次多人包增加三人 v4 模型身份接收；小游戏 v2 独立包已包含同样的 v1 支持并增加 v2，故不要再另行覆盖或重启主 Python 服务来重复实现。小游戏工作区的旧 `server.py` 没有主仓多人 AI 房间能力，绝不能把小游戏 `web/` 全量覆盖到主服务器。

网页、独立 collector、独立微信服务三个 `GameEngine.js` 副本必须分别校验，公网网页文件的哈希不能证明其他两个服务副本已经升级。引擎性能优化不改变贡献或联机协议版本；微信正式在线能力仍为双人，不能因测试直接调用三人 validator 就声称扩展了在线协议。

## 接收器明确文件清单

来源工作区为 `C:/Users/zcz/.codex/worktrees/wechat-minigame/line game`。本次重新核验全部本地包工件及源码哈希，与准备收据一致：

- 本地目录：`local_artifacts/wechat-contribution-deploy-20261023-0121-02`。
- `bundle.zlib` SHA256：`22a327e876166a0c1f673815666caf4e258228351b731a8bcc9355d0625a7637`。
- `manifest.json` SHA256：`c213457c5091178222343f63d902338fcb3b85ee27369ede18946415d606ebb6`。
- 独立服务九文件：`web/backend/training_contributions.py`、`web/backend/contribution_asgi.py`、`web/tools/validate_contribution.mjs`、`web/tools/training_contribution_schema.mjs`、`web/web前端/{GameEngine,ReplayCodec,StartingPoints,ResearchAI}.js`、独立服务的 `web/package.json`。

服务包内的 `backend/` 是已校验的独立运行布局，不应直接映射覆盖主服务的 `web/web后端/`。四个传输入口为冻结 `bundle.zlib`、`unpack.py`、`activate.py`、`launch.py`；生产账号、环境、TLS、SQLite、日志、原始棋谱、实验目录和模型训练产物不在清单中。

远端目录按最新包指定为 `/home/ubuntu/line-game/.deploy-artifacts/collector-v2-20261023-0121-02`。旧 `collector-v2-20261022-01` 包、已取消的请求和历史 `site.last-observed.json` 都不能作为此次当前站点授权依据。本轮已有用户上线授权，但仍必须执行下面的真实现场条件检查。

## 可执行预检与防漂移工具

所有工具在 `release/backend/`，主控传输 manifest 应绑定这些源文件 SHA。

1. `preflight-wechat-engine.py`：从 `systemctl` 当前服务 cwd/PID 找独立微信服务，检查最新 profile 冻结清单 51 文件，只在新 artifact 目录创建候选，替换一个引擎，并通过当前实际 `validate-action.mjs` 做对照。前后检查服务身份、所有文件和 `accountProfile` 能力未变。`--local-service-root` 只可用于本地验证，明确输出 LOCAL，不能冒充现场。
2. `guard-wechat-engine.py --receipt <preflight.json> --phase before|after`：15 分钟内即时复核所有绑定文件、服务身份、备份和资料能力。
3. `profile-release-lock.py`：与已有资料部署工具使用同一个 `serviceRoot.parent/.wechat-profile-activation.lock` 的 `O_CREAT|O_EXCL` 文件锁协议。不是另取一个 flock 就能防止资料部署并发。只释放绑定 pid/runDir/inode/hash 的自身锁；状态不确定时保留供恢复。
4. `replace-wechat-engine.py`：必须由 `sudo -n /usr/bin/python3 -B` 执行。资料部署器将服务目录设为 root:1000/0750、源码设为 root:1000/0640，ubuntu 无写权限。该小工具仅允许冻结 `9d88e271…` 与 `469b9c…` 双向替换、固定目标文件与当前 run 下的来源；检查锁与 inode/哈希，保留 uid/gid/mode，fsync 文件及父目录，失败只清自身 pending 文件。不得修改整个服务权限。
5. `bind-collector-site.py --root <collector目录>`：由 sudo root 执行。读取实际 unit/PID/cwd，只保留 `LIFELINE_CONTRIBUTIONS_DIR`、`LIFELINE_NODE`、`PATH` 三个环境白名单；检查真实 Python/Node 可供 ubuntu 运行、unit 文件哈希、生产数据库 stat 的 device/inode、无激活锁/dropin。使用实际服务 runtime，以 uid/gid 1000 在临时收件箱验证六份合成回放、重启后重复提交和 `inbox/inbox_v2=[1,5]`。不向生产 API 提交合成数据，不打开生产数据库。

绑定工具成功输出单个 JSON，`status=FRESH_REMOTE_SITE_BINDING`、`activationRequired=true`，新写 `site.json` 与 `site-review.json` 为 0644，旧绑定归档不覆盖。全部 checks 仅由真实完成的检查赋值。若精确的 0121-02 九文件包已在运行且成功激活收据/dropin/PID/cwd/健康匹配，则输出 `ALREADY_ACTIVATED_EXACT_0121_PACKAGE`、`activationRequired=false`，主控跳过 launch；其他来源的 v2 不能自动冒充本包成功。

引擎替换 CLI：

```text
sudo -n /usr/bin/python3 -B replace-wechat-engine.py
  --service-root <preflight.serviceRoot>
  --source <本次run/server-GameEngine.js 或本次preflight备份>
  --expected-before <当前已绑定SHA> --expected-after <目标SHA>
  --lock-receipt <本次run/profile-lock.json> --owner-pid <发布父进程PID>
```

## 回滚和故障窗口

微信规则校验器每次请求启动新的 Node 子进程，因此只替换引擎无需重启 Python 资料服务。失败时由主控在仍持有 profile 锁的情况下使用同一 root helper 恢复本次精确备份，不能恢复旧数据库。即使 helper 已原子替换但回包丢失，必须检查实际哈希识别状态，不能只依赖父进程布尔变量。

资料服务本身已是 schema3，不能使用原始 schema2/r4 数据库回滚；此次只换一个 JS 文件，根本不需要资料数据库迁移。collector 新增表并保留同一数据库 inode，原激活脚本会先停止候选、恢复自身 dropin 配置、保留当前数据库后重新启动旧收集器。不要用早期备份覆盖新收到的数据。

独立审查同时指出旧前端原子工具的窗口：`exchange(live,candidate)` 之后、候选 rename 或激活收据落盘之前可能异常。仅检查 activation receipt 或父进程 `frontend_swapped` 不够。主控已接收要求，按 prepare 收据的旧/新完整树哈希识别 live/candidate/rollback，恢复该窗口；本审计没有修改旧冻结工具。

## 本次证据与边界

- `backend-audit.json`：两工作区限定源清单、collector 工件及源码重新匹配。Python urllib 因本机证书链失败的请求保留为失败记录，没有关闭 TLS 验证。
- `backend-public-status.json`：随后用系统证书信任完成三个真实 GET，均 HTTP 200；游戏正常、微信资料能力存在、collector 仍仅 v1。检查时间为 2026-10-22 16:48:26 UTC。
- `backend-engine-compatibility.json`：最新已部署 profile 冻结副本的 51 文件匹配；`9d88e271… → 469b9c…` 54 个完整有序规则/领土状态和 8 次实际 stdin validator 比较一致，只有引擎文件变化。
- `backend-tools-check.json`：环境白名单、旧绑定归档、实际隔离 collector 六份合成数据与重启去重通过。真实 Linux unit/PID、权限、生产 DB 身份仍须服务器执行，不在本地结果中冒充通过。
- `test-engine-replace.py`：5 项真实文件替换/回退/源漂移/锁漂移/rename 失败/替换后 fsync 失败路径通过。Windows 上仅 POSIX fd 权限和目录 fsync 被替代，Linux 所有权与目录持久化不能由此宣称已验。

小游戏 0.12.1 官方开发版本上传、体验版、手机验收、审核与公开发布是独立状态。以上后端审计不改变其边界。
