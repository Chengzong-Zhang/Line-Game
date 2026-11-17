# 已完成终局计分后的 PASS：修复前红测

新测试 `node web/web前端/tests/verify-winning-pass-completion-20261117.mjs` 在旧 Worker 代码下退出码 1，并且失败于目标断言：原生终局计分完成并确认 BLACK 唯一胜者后，helper 仍返回 `null`，预期是 `{point:null,type:"pass",score:1000000}`。

测试使用三人 custom-start reinforced-loop 夹具，按实际行动方逐步合法重放，并校验完整状态哈希 `26a611140eaa1f0234be57530274581e6ae5c1057db168971643549467332aff`。它从当前产品 `AIWorker.js` 原样提取 helper，通过查询参数相同的原生引擎和快照函数调用；不改 helper 函数体。可注入时钟在前置检查期间保持 0，仅在原生 `_updateTerritories()` 为终局完整计分后变成 61ms。观测到计分恰好一次，BLACK 21、WHITE 11、PURPLE 1，唯一赢家 BLACK；调用前后源状态一致。该回归只针对**已完成计分后越过软时限**，不改变计分开始前已过期的保留原策略语义。

完整输入和源码哈希、退出码、预期、计数和计时见 [基线收据](./winning-pass-regression-baseline.json)；stdout/stderr 原始字节保存在 `working/tmp/ai-root-cause-20261117/winning-pass-regression-baseline/`。该次运行墙钟约 0.343 秒、采样 CPU 约 0.359 秒，外限分别 10 秒和 3 秒。第一次试运行因夹具含显式 PASS 而误调用 `playMove(null)`，属于测试构造错误，与产品无关；已修正并将该次日志单独保存在同一临时目录，以上红测是修正后的结果。尚未在修复后重跑。
