# 榜单身份和注销边界补充

本记录取代 `ladder-session-review.md` 中关于全局注入兼容及当时文件哈希的描述。当前代码移除未配置、未使用的 `LIFELINE_SHARED_LADDER` 注入入口，只通过同源会话桥读取榜单。

成功的 Web 登录记录最终认证响应 URL 的 origin 并持久保存；榜单只有在该来源与页面 origin 精确一致时才能交换旧 Web 令牌或提示密码验证。旧登录记录缺来源及不同来源均拒绝，提示用户在此站点重新登录；只执行无凭据的能力探测，不发送令牌或密码。会话身份包含 origin，来源变化亦会取消请求和清除会话。

退出登录开始即清除内存和持久登录信息及网络认证令牌；离房失败也继续完成本地注销。测试覆盖离房 Promise 拒绝、最终登录响应源记录和持久化、两种认证模式下来源缺失/不匹配不发登录请求、注销后旧注入无效以及正在请求时身份变化。

以下命令通过：`node web/web前端/tests/verify-auth-origin-logout-round4.mjs`、`node web/web前端/tests/verify-shared-ladder-session-round4.mjs`、`node web/web前端/tests/verify-topology-round4-ui.mjs`、`node web/web前端/tests/verify-language-transient-feedback.mjs`、`node web/web前端/tests/verify-topology-round2-app.mjs`、`node web/web前端/tests/verify-online-recovery.mjs`。均为本地模拟；未向真实共享服务发送凭据。实际浏览器与账号联调仍须另验。

本次 `SharedLadderSession.js` SHA-256 `8616BD09207A1CE53510333ADE6338A1C8F9EBFB234588881F10456A1C463011`；`SharedLadder.js` `15A47701FF6ECD859229D94570E21A745EC6E9ED7CAB3B3B2A191973A2E9AAF8`。最终集成后需重新核对文件与缓存版本。
