# 本地编译候选联机回归

2026-11-14，F 独立验收席位请求配置为 `gpt-6.1-sol / high`。来源工作树为 `C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game`，运行时来源提交为 `279b5d75`。此次仅准备本地在线候选、运行隔离回环服务、修订当前产品回归测试与记录证据。

## 结果

最终 `online-integration-run13/result.json` 为 `PASS_COMPILED_VM_LOCAL_HTTP_WS`，场景为 `PASS_COMPILED_UI_LOCAL_HTTP_WS`。39 项检查通过，包含 30 次真实 Canvas 坐标点击、6 次原生触摸滑动、11 个双端状态同步检查点和 26 个 Web 权威状态快照。Mini 发出 15 次请求，Web 发出 20 次请求，均映射至本次随机端口的 `127.0.0.1`。阻断传输计数与运行异常计数均为 0。

完成路径如下。

- 冷启动可玩棋盘、拒绝同意不发送登录或网络、明确同意后登录，验证候选 HTTPS 服务来源与当前同意版本。
- 通过原生房间设置为红方选择真人，打开悔棋后建房，Web 通过独立口令会话加入。错误口令返回真实 401，旧 JWT 交换入口保持原拒绝契约。
- Mini 从实际绘制合法点选点并确认，Web 控制器在规则阅读期间落子，双方 Worker 和权威服务完整规则状态哈希相等。
- Web 发起悔棋，Mini 点击实际绘制的同意按钮，回退至请求者最后落子之前。双方记录、正式分数与行动方一致，重落后恢复原完整状态哈希。
- Mini 后台关闭真实 WebSocket，前台重新连接同房同局面。双方连续 PASS 得到同一终局，结算详情返回、复盘工具返回、退出复盘均保留原权威状态。
- 双方重赛投票、重新准备、认输确认。Mini 离开释放其席位，剩余 Web 终局继续保留，最后一位真人离开后关闭房间。
- 原生账户按钮完成一次性关联与解除，原 Web 口令仍可使用，旧账号库逐字节不变，客户端持久存储没有口令或认证令牌。

场景与服务进程均已停止。所有计时器、Worker、Socket 与请求的剩余计数为 0，临时测试数据库已删除。服务来源与测试来源运行前后哈希相等。

## 候选与来源

在线候选为 `0.14.4-cc5f8fd9f7e5-1ozQ4M`，路径位于 `working/tmp/geometric-space-ui-20261114/online-candidates/`，包体为 20,721,724 字节，35 个候选文件复验通过。`prepareCandidate` 使用 `online: true`、`apiBase: 'https://lifelinegame.cn'`，该来源取现有 `wechat/ci/README.md` 的公开服务配置。准备过程分别在独立目录重建两次并比对，既有离线 dist 保留。

产品模型绑定现有 `working/docs/verification/pass-discipline-20261025/combined-admission-v5-r2.json`。准备器验证既有准入封印、模型 SHA 与参数，模型内容保持原值。

服务快照位于 `working/tmp/geometric-space-ui-20261114/service-stage/`。从当前工作树提取独立 ASGI 入口、后端 Python 兄弟依赖、规则验证器、规则/状态/AI 静态及动态导入闭包，并补齐本机已安装 `@noble/hashes 2.4.0` 的 6 个必要运行文件，共 121 个文件。每个复制文件校验 SHA，最终再次比较全部当前原文件与快照文件，均匹配。快照只含上述源码与依赖源码，测试数据库由 runner 在其独立输出目录新建。候选记录的 224 个来源文件最终亦与当前工作树逐项匹配。

| 工件 | SHA-256 |
| --- | --- |
| candidate.json | `4f9f83071e8765b4560f2760aa934c452fbaab853c6ffcd682590e7fd3fcaf0f` |
| dist/game.js | `bc7536e38a0517076193f9582a2ab3222a9e12b2d2cd4d39a6d6a0f4d0555a44` |
| dist/workers/index.js | `3591823d403b7db6fcf4d2ef6d0bcdefa0beac72621dee0cb585e9d98289e37a` |
| dist/build-manifest.json | `cc5f8fd9f7e5a0427cded36aa1ffe8f8c7925fbf5c02c314be797bec633283cb` |
| service-stage-receipt.json | `4d2ac9a646ca4cc916a88395ffa568f072b5445d1248a6240a0fb4a6448a2c26` |
| run13/result.json | `365cac0e976dd118d990cc6c7d57a4039789f8be194cc508a9c55bd2e6ad7c5d` |
| run13/scenario.json | `ed4bc4c941343c4dd26c0ee44830307965fdc8c56a0449f7e62ceb39de655703` |
| captured Web bundle | `ac20f8ca4743856f5eb6ef9b05ad136d558eb58e6a79ad7bd80e252e2f074295` |

## 执行命令

以下在上述工作树执行，输出目录需为新的独立目录。准备脚本与原始收据留在本机证据目录。

```powershell
node working/tmp/geometric-space-ui-20261114/prepare-online-review.mjs
& 'C:/Users/zcz/anaconda3/python.exe' 'wechat/minigame/tests/compiled-online-runner.py' `
  --auth-mode password `
  --stage 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/geometric-space-ui-20261114/service-stage' `
  --frontend-stage 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game' `
  --candidate 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/geometric-space-ui-20261114/online-candidates/0.14.4-cc5f8fd9f7e5-1ozQ4M' `
  --output 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/geometric-space-ui-20261114/online-integration-run13'
node wechat/minigame/tools/prepare-candidate.mjs --verify 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/geometric-space-ui-20261114/online-candidates/0.14.4-cc5f8fd9f7e5-1ozQ4M'
git diff --check -- wechat/minigame/tests/compiled-online-e2e.mjs wechat/minigame/tests/compiled-online-harness.mjs
```

## 回归工具修订与中间失败

沿既有 runner 执行首轮后发现旧场景沿用旧账户标题、账户弹窗/action sheet、旧同意版本、无设置建房、旧复盘按钮及整房离开契约。当前产品采用内联账户按钮、可编辑房间设置、当前同意版本、复盘导航，并保留剩余真人席位。授权后仅修订两个当前测试文件，保持同意、账户、读取、结算、复盘、重赛、认输、传输隔离与清理断言，增加真实滑动、悔棋和当前房间恢复路径。

原始 `run1` 至 `run11` 失败证据完整保留。其原因包括陈旧控件定位/版本、测试滚动和固定底部热区选择、白名单缺少精确 `GET rooms/current` 与 `POST rooms/{code}/undo`、最小快照初始缺少校验库依赖，以及房间初始 AI 席位需在真实设置中选择真人。`run12` 完整通过。补入 Canvas 手势计数后最终 `run13` 再次完整通过。全部失败轮次均完成其进程与临时数据库清理。测试适配沿当前产品契约实施。

| 最终测试来源 | SHA-256 |
| --- | --- |
| compiled-online-runner.py | `050b209b2afa39606363d37b82c82c43650845f992b298116a66e0d7ce703ddf` |
| compiled-online-e2e.mjs | `02f72735c0d951eafa6ae22c67f7b72ad73e9ab43460e323792445e4778e9d6e` |
| compiled-online-harness.mjs | `af7961e4aacbd272dae0dce32a0b11db0b5b06791be6434ddbe9bbc6ccce0924` |

## 验证范围

Mini 执行冻结候选主包与 Worker 的实际字节，输入来自绘制坐标与原生触摸事件，服务使用真实回环 HTTP/WS。Web 执行当前来源打包后的 Network、Controller、Engine 与 ReplayCodec。本编译场景的 Web 口令由测试回调输入。主控另在三个真实浏览器尺寸使用明确的合成 HTTP 响应，核验 DOM 口令表单输入、错误重试、成功后继续、字段清除及存储保护，结果见 ACCEPTANCE.md 和最终浏览器收据。WeChat 平台登录交换为合成测试身份，本项记录对应本地编译 VM 验收。真机、微信原生宿主、外部服务联通、上传、体验版、提审与公开状态由相应阶段单独验收。
