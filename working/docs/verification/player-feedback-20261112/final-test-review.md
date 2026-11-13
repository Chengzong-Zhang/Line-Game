# 最终测试适配独立复核

`async_recovery` 对四份测试补丁、对应生产合同和 `ai.md` 完成只读审阅，结论通过，阻断项为 0。文件 SHA-256 与逐项结论见 [final-test-review.json](final-test-review.json)。执行结果沿主控和作者的运行收据记录。

- `verify-online-start-undo.mjs` 的原型替身对齐 OnlineApp 实际模块身份，创建请求明确进入 shared 权威入口。AI 席位检查使用生产 `roomSettingsFromBoard`，原有起点、房间更新、AI 身份与悔棋投票检查完整。
- `verify-topology-online-app-entry-v1.mjs` 分别检查 direct/shared/legacy 与版本化 prepare/commit 路径的预检顺序，并要求失败后返回。规范棋盘、重连身份和能力声明检查继续保留。
- `verify-multiplayer-safe-pass.mjs` 依据既有 V4 产品合同精确保留策略落子排名。显式 PASS 的替换需要完整严格面积获利证书，证书耗尽保留 PASS，原生终局、合法性和完整源状态检查继续执行。
- `verify-multiplayer-standard-defense.mjs` 的连切例改为精确比较原策略落子、合法性与 PASS discipline 状态。严格防守支配、实际回应模拟、低捕获候选过滤和完整状态隔离检查保持完整。

这些变更修正测试入口与已有产品合同之间的漂移。棋力和实际设备覆盖按专项报告与集成收据解释。
