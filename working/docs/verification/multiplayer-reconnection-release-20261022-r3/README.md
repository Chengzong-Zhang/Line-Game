# 多人切断重连修复：最终发布记录

状态：`PASS-CURRENT`（下述规则、发布资源与服务检查）。网页及服务器已发布，小程序 **0.11.2 开发版本已上传**。微信体验版配置、提审、公开发布及手机真机验收没有执行。

网页发布标识：`web-multiplayer-reconnection-20261022-r3`。资源版本：`20261022-reconnection1`。地址：https://lifelinegame.cn/ 。刷新页面加载新版本。

## 修复与同步范围

每次成功切断后，重新检查所有玩家的存活节点能否连接。保留行动方原有优先顺序，恢复物理线段和逻辑边，避免第三方移除阻挡后漏连，导致后续攻击误删仍有通路的节点。真正失联的节点仍会清除。

- 网页：以现场核验的 `web-frame-latency-20261021` 为基线，功能差异仅为十行重连修复，其余为缓存版本更新。88 个运行文件、29 个更新文件。工作区后续并行优化未打包。
- 小程序：共享网页规则源，编译主程序及 Worker，成功上传开发版本 0.11.2。官方主包 1,359,084 bytes，总包 19,512,978 bytes。上传收据在小游戏工作区 `docs/verification/wechat-0112-reconnection-20261022/`。
- 服务器：微信服务位于独立发布目录，使用旧版 2/3 人规则引擎副本。对该副本应用相同十行修复，保留现有设置校验与房间协议。没有扩大多人联机能力，也没有更改 Python 后端、数据库、服务配置或模型。

## 本次验证

- [候选检查](candidate-checks.json)：8 项网页回归、28 个 JS 语法检查、缓存引用、包内清单与哈希、凭据模式和文件大小检查通过。
- 多人重连测试覆盖 87 个场景：3–6 人、座位、两类棋盘、v1/v2、旋转镜像、连续切断、阻挡仍存活、真实清除、Superko 回滚和棋谱。
- [跨端检查](cross-target-checks.json)：冻结网页与上传的小游戏 Worker 在四人反例的 8 个状态上，规则状态和哈希一致；C 切断后 a1 恢复，D 切断后 a 存活。
- 小游戏定向检查 9/9 通过；官方上传成功并正常退出 0。
- [部署收据](deployment.json)：发布前后，服务器网页引擎通过四人反例；真实安装的动作校验器通过三人重连反例、双人状态及双人动作检查。三人反例已验证在旧引擎失败、修复后恢复 `PURPLE` 的 `4,1|4,4` 边。
- 服务器 88 个运行文件、[公网 29 个更新文件](public-after.json)哈希一致；[首页、清单与微信状态](public-metadata.json)通过。游戏、棋谱收集、微信三项服务健康，PID 未变，无重启。
- 浏览器 Canvas/触摸交互、手机真机、微信真实登录：`NOT_RUN`，不能从上述代码和服务检查推断已验收。

## 发布过程与保留证据

第一次尝试的检查器误用了不存在的服务端路径，网页切换后自动回滚；原收据保留在 `../multiplayer-reconnection-release-20261022/deployment.json`。

第二次尝试已经找到独立微信服务，但隔离候选未引用已安装的 `@noble/hashes` 依赖，因此在切换前停止，线上未变；收据保留在 `../multiplayer-reconnection-release-20261022-r2/deployment.json`。依赖补齐后，隔离候选通过检查。

第三次尝试复用完全相同的已测应用代码，仅修正候选依赖引用，随后成功发布。密码只在用户授权的本机 SSH 窗口输入，没有记录；发布工作进程独立于 SSH，结果已持久化。

## 回滚材料

网页原目录完整保留在服务器：
`/home/ubuntu/line-game/.deploy-artifacts/web-multiplayer-reconnection-20261022-r3.rollback-web前端`。

微信服务引擎原文件保留在：
`/home/ubuntu/line-game/.deploy-artifacts/web-multiplayer-reconnection-20261022-r3/server-GameEngine.before.mjs`。

服务器引擎补丁前 SHA-256：`8db6b7a516dfb63efe4ca3abe7adaf35d563b48cfbc49130e71f03bcf0591b12`；补丁后：`4678601dee90dc29f37128fd6ff7abe603a94f0fe9fb8ff674bb72b4cde98b60`。

网页引擎 SHA-256：`cd2409dd18d29c81cc6cb092d9b1b65d5cdb1561eddef4e3018abfe79ed4d6bb`。

发布脚本对源文件、候选和回滚文件均绑定哈希，异常自动恢复。未来手工回滚时应同时恢复网页目录与微信服务引擎，并再次执行三个服务的健康检查；不要覆盖部署后出现的其他修改。

## 可复核命令

```powershell
python docs/verification/multiplayer-reconnection-release-20261022-r3/check-release.py
python web/tools/verify_frontend_release.py --bundle local_artifacts/multiplayer-reconnection-release-20261022-r3
python docs/verification/multiplayer-reconnection-release-20261022-r3/verify-public-metadata.py
```

服务器实际 Node 版本为 v22.23.3；精确的预检、切换及检查命令保留在 `remote-release.py`，输入、状态哈希和源码清单见相邻 JSON 文件。已发布后不要重新执行准备或部署脚本覆盖既有收据。
