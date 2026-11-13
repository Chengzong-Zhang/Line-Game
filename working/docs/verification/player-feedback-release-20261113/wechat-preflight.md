# 微信 0.14.4 生产候选准备

本地生产候选已准备并通过双重建、完整文件清单及源码哈希核对。35 项候选文件共 20,579,779 字节，主包 2,425,963 字节。联机服务地址为 `https://lifelinegame.cn`，`onlineEnabled=true`，基础库为 3.17.4。

候选目录为 `working/local_artifacts/player-feedback-release-20261113/wechat-candidates/0.14.4-f5363a166d81-1KGmRa/`。`candidate.json` 的 SHA-256 为 `9f0da1e55a3c87459d4e022278d2adca6a586d46144373db6949a9a703cae7b8`。

构建来源为 `9472c4a6`，另有本次获准更新的上传说明文案。原 0.14.4 离线 `dist` 保留。候选记录的 219 项输入和 27 项原生兼容替换均与当前文件一致。上一阶段 85 项冻结源码清单零差异。详细结果见 [生产候选收据](wechat-online-candidate.json)和[发布预检收据](wechat-preflight.json)。

## 本机执行入口

在当前 checkout 根目录执行以下无网络计划命令。

```powershell
node wechat/ci/transfer.mjs plan --online --candidate working/local_artifacts/player-feedback-release-20261113/wechat-candidates/0.14.4-f5363a166d81-1KGmRa
```

该命令已实际退出 0。当前 `wechat/ci/` 没有直接安装 SDK，本机已有官方 `miniprogram-ci` 2.1.31 安装位于 `working/tmp/publication-20261101/ci-isolated/wechat/ci/node_modules/miniprogram-ci/`。

本次 ignored 执行器复用当前版本化 `transfer.mjs`，显式注入上述 SDK，并沿用输出字段白名单。默认动作是计划。上传或预览须指定 `--execute`，由主控执行一次并读取持久收据。

```powershell
node working/tmp/player-feedback-release-20261113/run-wechat-transfer.mjs --action upload --candidate working/local_artifacts/player-feedback-release-20261113/wechat-candidates/0.14.4-f5363a166d81-1KGmRa --private-key $uploadKeyPath --execute
```

`$uploadKeyPath` 应由主控指向本机仓库外现有对应账号上传密钥。本轮只核对文件存在、AppID 文件名和普通文件属性。密钥内容未读取，实时认证与白名单状态待官方响应确认。执行器的预览动作使用 `--action preview`，返回二维码文件的本地位置。新传输收据写入 `working/local_artifacts/player-feedback-release-20261113/wechat-transfers/`。

候选生成使用现有显式 online 入口与已封存的终局策略准入报告，完成两次独立构建与逐字节核对。在线候选和审核边界相关的 5 项测试全部通过，耗时约 12.13 秒。本轮沿用历史策略准入材料，未进行新训练或新强度准入。

## 体验、审核与公开发布

官方 CI 文档支持小游戏的代码上传和预览。本机 2.1.31 SDK 及现有传输工具暴露相应交付操作。后续步骤由主控在微信公众平台登录会话中执行。[官方 CI 文档](https://developers.weixin.qq.com/miniprogram/dev/devtools/ci.html)

1. 读取当前开发版、体验版、审核版和线上版，确认本次上传的账号、机器人、0.14.4 版本及上传说明。
2. 将本次开发版设为体验版，核对体验版标识和访问入口。
3. 核对审核表单中的名称、引擎、更新说明与所选 0.14.4 代码。涉及既有账号身份或资质的字段以现场材料为准。
4. 提交后读取明确的成功结果和审核版本状态，保留平台显示的时间。审核通过后执行本次已授权的公开发布，并重新读取线上版本。

官方指南分别定义开发版、体验版、审核中版本和线上版本，并说明体验版从开发版选择、审核结果到达后可发布至线上。[官方协作发布指南](https://developers.weixin.qq.com/miniprogram/dev/framework/quickstart/release.html)

本轮未发现已经配置并验证的开放平台提审或发布 API 集成。已尝试的旧开放平台文档地址及猜测的新地址返回失效页，因此 API 路由与该账号适用认证仍未核实。现有后台 UI 是可继续核对的发布入口。

历史上传记录只用于定位工具和曾出现的 IP 白名单问题。当前渠道状态仍待主控现场读取。Node、候选哈希、代码上传、体验版、微信真机、审核和公开发布分别记录验收结果。
