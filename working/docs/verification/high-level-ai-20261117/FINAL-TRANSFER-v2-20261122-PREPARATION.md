# 两批留出评估准备：工程验证（2026-11-22）

状态：**固定前缀已冻结，实际候选和两批job尚未准备或启动**。纠正V8 evaluation每批最多2开局的限制：R3生成A/B两批，各2开局、16局，计划总32局；两批使用同一原授权截止 `1795365000000`。先前R2单批4开局准备器保留为不可用的开发证据。

| 文件 | SHA-256 |
| --- | --- |
| `working/task/high-level-ai-20261117/FINAL-TRANSFER-v1-20261122-OPENINGS-R2.json` | `06169fa9df941ad83eacd9083e0272de44fb1297b3ee05903302d10f60b17493` |
| `working/task/high-level-ai-20261117/FINAL-TRANSFER-v2-20261122-PROTOCOL.md` | `6364478ff9feebb753368a78b46613237c5c37620b15745fcebe97643bb4f873` |
| `working/tools/prepare-FINAL-TRANSFER-v1-20261122-r3.mjs` | `10164840fbe99d3aa46365af90cb049a9199fce2f7bf88394cb1cbbb9c491d6a` |
| `working/tools/run-FINAL-TRANSFER-v2-20261122-checked.mjs` | `24c68ddcce84ef154fe6565ac77b5c472be3b595cd531905feb79e8792e253f6` |
| `working/tools/verify-FINAL-TRANSFER-v2-20261122.mjs` | `df63166aafef693c1c1541645d3b2d0195438f5dcf0e4de231bf3ceea105ad9a` |

实际命令 `node working/tools/verify-FINAL-TRANSFER-v2-20261122.mjs` 退出0，结果 `PASS_FINAL_TRANSFER_V2_G5_AND_GATE`：使用原V8 main和G5规则、模拟transport和零新增单元，分别接受两套2开局/16赛程配置、拒绝旧4开局配置；检查32赛程互异且每对手8局。其余合成证据测试覆盖plan哈希、源漂移、cycle运行中、授权窗口截止、B在A完成前拒绝、A最终attempt正常与异常退出。测试未调用真实模型评分、搜索或实际worker。另一名审查agent只读核查上述脚本及收据契约并独立重跑同一测试，通过。

训练进行时执行 `node working/tools/prepare-FINAL-TRANSFER-v1-20261122-r3.mjs --best-checkpoint` 返回退出码1和“Loop must have completed a generation and be quiescent before freezing final replay”，是预期拒绝；未生成实际job。待最终候选和replay满足协议后，R3才能生成任务，并由wrapper在动态载入V8前后重新核验固定plan/源/cycle/候选/窗口。B前置门禁核对A的16条逐局ID与状态、进度及最后attempt退出，不独立复算比分或重放全部轨迹；完成后的统计须另验。无真实终评、真人、手机、棋力或发布结论。
