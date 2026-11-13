# 微信官方后台只读核查

2026-11-13 北京时间 16:09、16:12、16:16，通过项目服务器的既有账号配置完成微信官方 API 鉴权和只读查询。匿名结果见 `mini-backend-api.json`。服务器配置的 AppID 与当前候选、`wechat-topology-fix-20261030`、`wechat-minigame` 三个工程的 `project.config.json` 均匹配。核查时间、返回码和匹配布尔值已写入收据。

## 查询结果

| 查询 | 实际范围 | 官方返回 | 可确认事项 |
| --- | --- | --- | --- |
| 稳定版 access_token | 普通模式，`force_refresh=false` | `errcode=0` | 当前项目配置可完成官方鉴权 |
| JS 错误列表 | 2026-11-07 至 2026-11-13，全部错误类型及版本，起始 offset 0、limit 10 | `errcode=0`，`totalCount=0` | 本次请求返回 0 个错误模式 |
| JS 错误列表扩展查询 | 2026-10-15 至 2026-11-13，含首尾 30 日 | `errcode=0`，`totalCount=0` | 扩展窗口请求被接受并返回 0 个错误模式 |
| 用户反馈列表 | 全部类型，第 1 页，每页 20 条 | `errcode=0`，`total_num=0` | 本次全类型列表返回 0 条记录 |
| 微信客户端版本列表 | 官方 `getVersionList` 返回范围 | `errcode=0`，`cvlist=[]`；补查确认该字段存在且为长度 0 的数组 | 本次请求返回空客户端版本分组 |

JS 错误接口聚合错误模式。官方当前文档给出分页最大 `limit=30`，对最大历史跨度及保存期限没有明确说明。本轮扩展查询覆盖请求日期 2026-10-15 至 2026-11-13，接口对该请求返回成功；更早历史与平台实际留存覆盖仍待后台记录验证。用户反馈列表接口提供类型与分页参数，历史留存期限也需另行核实。[JS 错误列表](https://developers.weixin.qq.com/miniprogram/dev/server/API/operation/api_getjserrlist.html) · [用户反馈列表](https://developers.weixin.qq.com/miniprogram/dev/server/API/operation/api_getfeedback.html)

上述 0 条记录无法判定玩家反馈 F01/F02 的设备场景是否发生。逻辑等待、已处理的超时、进程退出或错误上报覆盖均影响后台可见证据，原始棋谱、复现前缀及设备场景仍有核对价值。本轮工程故障注入、恢复与保存回归的结果保留在各专项验收报告。

## 官方接口适用范围

稳定版 token 使用官方普通模式。官方说明该模式在已有有效 token 时复用有效值，支持小游戏；本轮各次查询均使用 `force_refresh=false`。[小游戏稳定版 access_token](https://developers.weixin.qq.com/minigame/dev/api-backend/access-token/api_getstableaccesstoken.html)

JS 错误列表、用户反馈列表及客户端版本列表的官方适用范围均包含小游戏。`getVersionList` 提供微信客户端版本信息，小程序代码包发布版本仍以代码管理和发布记录为准。本轮官方 API 后台核查已经完成；管理页面的扫码状态作为页面访问情况单独记录。[JS 错误列表](https://developers.weixin.qq.com/miniprogram/dev/server/API/operation/api_getjserrlist.html) · [用户反馈列表](https://developers.weixin.qq.com/miniprogram/dev/server/API/operation/api_getfeedback.html) · [客户端版本列表](https://developers.weixin.qq.com/miniprogram/dev/server/API/operation/api_getversionlist.html)

分阶段发布计划接口要求第三方平台的 `authorizer_access_token`。本轮使用的项目 AppSecret 鉴权适用前述运维接口，发布包版本列表的核验仍需相应代码管理证据。[分阶段发布计划](https://developers.weixin.qq.com/miniprogram/dev/server/API/operation/api_getgrayreleaseplan.html)

## 凭据与匿名证据

经既有 `lifeline-cloud` SSH 连接，将只读程序通过标准输入交给远端进程。凭据读取、token、原始错误与反馈响应均在远端进程内存处理，输出采用固定字段白名单，仅保留返回码、匿名计数、有限客户端版本字段与账号匹配布尔值。收据排除 AppID 值、Secret、token、用户身份、反馈正文、堆栈和媒体。

程序使用系统 TLS 校验直连微信官方 HTTPS。查询权限与账号绑定已由实际成功返回确认，后台验收可记录为“官方只读 API 已完成，错误查询窗口返回 0 个模式，全类型反馈列表返回 0 条记录”。
