# 微信渠道后续步骤核查

2026-11-14，只读调查。渠道上传、体验版设置、提审和公开发布由主控唯一执行。本文记录调用条件与证据边界，实时执行结果见本次独立渠道收据。

## 现场条件

- 当前工作树为 `codex/geometric-space-ui-20261114`，调查开始时干净，远端为 `Chengzong-Zhang/Line-Game`。
- 上传密钥的两个既有受限本机副本存在，仅检查了文件名、大小与修改时间。未读取或输出其内容。
- 2026-11-13 的传输脚本在 `working/tmp/player-feedback-release-20261113/run-wechat-transfer.mjs`，它使用 `working/tmp/publication-20261101/ci-isolated/wechat/ci/node_modules/miniprogram-ci`，版本 2.1.31。
- 当前工作树 `wechat/ci/node_modules` 未安装，已有隔离 SDK 与其他微信工作树可用。2.1.31 的 `dist/@types/ci/index.d.ts` 无云测试、体验成员、审核或公开发布接口。`getLatestVersion` 的实际实现仅接受插件类型项目。
- `C:/Users/zcz/AppData/Local/微信开发者工具` 是工具数据目录，仅有 `User Data`。在本次检查的程序安装目录、注册卸载信息、开始菜单与桌面快捷方式中未发现可调用的开发者工具程序。
- Chrome 可执行文件和项目现有 `playwright-core` 可用。当前用户 Chrome 没有可附加的远程调试端口。已检查的专用浏览器会话目录为空。`.wechat-runtime/profile-login-20261022-213907` 为旧 SSH 登录中继。
- 项目源码和工具检索未找到第三方平台 `component_appid`、`authorizer_access_token` 或 `authorizer_refresh_token` 接入。此范围不能证明账号在公众平台上没有授权第三方服务商。

## 就绪矩阵

| 阶段 | 官方支持的入口 | 认证与前提 | 本次调查结论 |
| --- | --- | --- | --- |
| 开发版上传与预览 | `miniprogram-ci.upload` / `.preview` | 当前 AppID 的代码上传密钥、有效 IP 白名单 | 既有工具、SDK、密钥元数据已定位，主控执行 |
| 选择体验版 | MP 后台管理 → 版本管理，对应开发版设置为体验版 | 公众平台有效管理员/运营者会话 | 需查看当前后台版本并指定本次候选，上传收据无法确认此状态 |
| 体验权限 | MP 后台体验成员管理；第三方代调用 `POST /wxa/bind_tester` | 后台成员权限，或服务商权限集 18 的 `authorizer_access_token` | 管理员默认有体验权限，额外成员需真实微信号。代码上传密钥不授予此 API 权限 |
| 微信云真机 | MP 开发 → 开发管理 → 云测试服务，或版本管理中对应体验版的下拉入口 | 有效 MP 会话及该小游戏云测试权限 | 官方小游戏云测存在，智能探索无需脚本，需从实际后台提交并保存任务与报告 |
| 提审 | MP 后台版本管理；第三方代调用 `POST /wxa/submit_audit` | 真实资料/当前候选，或第三方平台授权链与权限集 18 | 普通 AppSecret 生成的 token 无法建立第三方代管授权，优先后台会话 |
| 审核监测 | MP 版本管理；第三方代调用 `GET /wxa/get_latest_auditstatus` 或 `POST /wxa/get_auditstatus` | 同上 | 必须核对返回的 `user_version` 和 `auditid`，0 成功、1 拒绝、2 审核中、3 撤回、4 延后 |
| 公开发布 | MP 后台审核通过版本发布；第三方代调用 `POST /wxa/release`，请求体 `{}` | 对应版本审核通过及有效渠道权限 | 接口发布最后一个审核通过版本，调用前必须确认版本属于本次候选 |

所有 `/wxa/` 地址以 `https://api.weixin.qq.com` 为前缀。官方第三方管理文档的适用范围明确要求第三方平台账号代调用，其他账号类型无特殊说明不能调用。权限集 18 和完整服务商授权链需现场核实，AppSecret 与上传密钥各自不足以代替。

## 云测试版本与接口边界

2026-08-10 的小游戏云测任务设置文档列出开发版与体验版、智能探索与自定义测试、推荐与自选设备、10 分钟快速与 30 分钟完整模式。快速开始页仍写仅适用体验版，后台实际可选项需要现场确认。建议先绑定准确候选的体验版，再提交现有智能探索测试，保留构建标识、设备、任务编号与报告。

小程序 MiniTest 的 `https://minitest.weixin.qq.com/thirdapi/plan` 有独立 Token 和项目 ID，但官方适用范围明确不支持小游戏，不能用该 API 作为本项目云真机交付入口。

## 账号状态证据

2026-11-13 的 `player-feedback-release-20261113/wechat-final-transfer.json` 记录旧候选 0.14.4 通过机器人 2 上传、生成预览，体验版、真机、审核与公开状态仍待完成。它与本次候选内容不同。

2026-10-30 的历史后台记录曾确认体验版 0.13.0 和提审成功，当时显示审核中、尚未提交线上版本。该历史记录不能推断今天的体验版、审核或公开版本。历史提审曾要求 Apple ID，用户已在当时后台填好，本文未读取其值。本次资料要求以当前表单为准。

当前公众平台会话与当前线上版本尚未由本调查认证读取。可用的继续路径是主控用项目已有 Playwright 与 Chrome 建立专用隔离会话，在实际出现登录二维码时由管理员扫码，随后继续全部已授权渠道步骤。

## 官方来源

- [miniprogram-ci](https://developers.weixin.qq.com/miniprogram/dev/devtools/ci.html)，本次读取的页面最近编辑于 2026-08-21。
- [开发者工具命令行](https://developers.weixin.qq.com/miniprogram/dev/devtools/cli.html)，命令目录包括登录、预览、上传、自动化与打开工具。
- [绑定体验者](https://developers.weixin.qq.com/doc/oplatform/openApi/miniprogram-management/member-management/api_bindtester.html)。
- [提交审核](https://developers.weixin.qq.com/doc/oplatform/openApi/miniprogram-management/code-management/api_submitaudit.html)。
- [最新审核状态](https://developers.weixin.qq.com/doc/oplatform/openApi/miniprogram-management/code-management/api_getlatestauditstatus.html)。
- [发布审核通过版本](https://developers.weixin.qq.com/doc/oplatform/openApi/miniprogram-management/code-management/api_release.html)。
- [小游戏云测快速开始](https://developers.weixin.qq.com/minigame/dev/minigame-testtool/quick-start.html)与[任务设置](https://developers.weixin.qq.com/minigame/dev/minigame-testtool/task-setting.html)。
- [MiniTest 适用范围](https://developers.weixin.qq.com/miniprogram/dev/devtools/minitest/fast_start.html)。
