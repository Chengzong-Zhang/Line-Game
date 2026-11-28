# 共享榜单身份边界：独立复核

2026-10-29，只读审查 `SharedLadderSession.js`、`SharedLadder.js`、`OnlineApp.js`、`OnlineAppState.js` 及对应测试；对照 all-platform 工作树的 `wechat_online.py` 和 `wechat_ladder.py`，未修改实现或连接真实服务。

之前提出的四项问题在本次源码中已关闭：

- 仅接受服务显式声明的 `legacy-jwt` 或已启用的 `password` 模式；缺失和未知模式不会发起凭据交换。
- 网页登录记录响应的认证 origin；旧记录缺 origin 及不同 origin 的账号不得在当前榜单服务上交换 token 或验证密码。
- 不再读取未绑定账号的全局共享会话注入；身份、origin 或 token 变化会取消请求、销毁共享会话并清空榜单。
- 本地注销先清空内存、持久化身份和网络 token，再尝试离房；离房失败不阻止本地注销。

密码验证只提交到固定同源路径，表单在请求前清空；未发现密码保存或日志写入。榜单请求使用同源共享 token 并拒绝重定向。服务端所需 status、登录响应和榜单字段与 all-platform 源码相符。

以下两项命令在仓库根通过：

```text
node web/web前端/tests/verify-auth-origin-logout-round4.mjs
node web/web前端/tests/verify-shared-ladder-session-round4.mjs
```

审查期间缓存版本从 round4b 切到 round4c，最初认证回归因测试打桩引用旧模块实例而失败；主任务同步测试版本后已重跑通过。验证为 Node 模拟和静态源码对照，不代表真实同源服务、浏览器视觉交互、设备或部署验收。旧账号缓存无 origin 时需重新登录才能查看榜单。

本次测试时 SHA-256：

- `SharedLadderSession.js`: `8616BD09207A1CE53510333ADE6338A1C8F9EBFB234588881F10456A1C463011`
- `SharedLadder.js`: `B983F9C7AB1E1AB8123C7155BD8625A11EF6987ED3C8C34749E632CD39F4EE57`
- `OnlineApp.js`: `6853BF6B094CF074BE30CC1431562E4FCA7A407B3B1B3E2020B657DD80B69541`
- `OnlineAppState.js`: `B835C4AB985E2B0CE2138F9E74CAA395706ACA167506DB8007B770769523B340`
- `verify-auth-origin-logout-round4.mjs`: `BEB4095EEB48E71972878DC50193FFC2D6100C3BD37D1CFC312788E6B048E6D7`
- `verify-shared-ladder-session-round4.mjs`: `80128E4FF79F21DA244C2A10195C79F8EC7B5B669CCE264D0192C8DB86786A0E`

再次改动或替换缓存版本后应按最终输入重新核验。
