# 共享榜单会话桥

联机舱双榜默认探测同源 `/api/wechat/status`，检查服务启用、协议 1、榜单能力和 Web 认证能力。登录网页账号后，服务明确宣告 `legacy-jwt` 时，才向同源 `/api/wechat/login/web` 交换共享会话；服务宣告 `password` 时显示当前账号及显式密码验证表单，通过 `/api/wechat/login/password-session` 获取会话。共享会话读取真实 `/api/wechat/ladder/{ai|human}`。全部路径固定同源、拒绝重定向；密码仅保存在当前表单与请求中，提交前清空表单，不持久化、不打印。独立宿主原有的 `LIFELINE_SHARED_LADDER` 注入方式继续可用。

共享会话只保存在内存；注销、账号或 Web 令牌变化、超时、组件销毁会清除会话并取消请求，旧响应不能恢复原账号结果。服务不存在或缺少能力显示不可用；未登录、密码错误、会话过期、空榜与正常榜分别显示。当前本地预览没有配套真实共享服务，测试使用模拟接口，不代表用户已有成绩、线上服务状态或服务器权威排位能力已在此 Web 房间接入。拓扑对局仍不计榜。

验证通过：

```
node web/web前端/tests/verify-shared-ladder-session-round4.mjs
node web/web前端/tests/verify-topology-round4-ui.mjs
node web/web前端/tests/verify-language-transient-feedback.mjs
node web/web前端/tests/verify-topology-round2-app.mjs
node web/web前端/tests/verify-topology-round3-ui.mjs
node --check web/web前端/OnlineApp.js
```

模拟测试覆盖能力缺失、旧 Web 会话交换、显式密码登录、用户切换及注销中的迟到响应、请求取消、过期与真实响应结构。未使用用户凭据，也未接触真实服务；浏览器视觉及真实共享账号联调需另验。

此次验证 SHA-256：`SharedLadderSession.js` `4DECFEC016E029291FB445FB2470589BEDF7E75A7B7090708C693A5E2A943516`；`SharedLadder.js` `5321C51754A0EBB8BBA3E8A5745251EC4F21DC1BBCD7E17B7F82305A4C45F6D6`；`verify-shared-ladder-session-round4.mjs` `9D28B9915CDBB0541A5DBCF3C1EBE9A4060A434298EBF1273BA24E6988FFE445`。后续集成更改需更新哈希。
