# 新十小时窗口：真实工程结果与八局启动

用户明确答复“追加10小时”。新窗口固定为北京时间 **11月19日22:17:53.219—11月20日08:17:53.219**，所有准备、恢复、工程检查和八局评估共用，不重新计时；不新增模型训练或发布。

## 已实际完成的工程检查

固定 b76、同一 prepared 输入，三个 G11 局面各两条路径均完成16次模拟；原检查器记录 logits/probabilities/value 逐项精确一致，保存的全部根 prior/visits/valueSum 和选点也一致，含 PASS。CLI exit0、`EXACT_FIXED_SIM_MATCH`，收据22:22:03.839—22:22:10.707、6.868秒；外层工具等待7.95秒是另一口径。

| 既有状态索引 | 旧路径 wall ms | V2 wall ms | 范围 |
| --- | ---: | ---: | --- |
| 0 | 1610.632 | 802.635 | 首请求 |
| 16 | 1263.814 | 547.846 | V2暖请求 |
| 32 | 1035.617 | 408.058 | V2暖请求 |

这是单次三状态的固定模拟工程观测，不能推广为普遍倍数、同时间更多模拟、棋力或手机结论。独立只读审查核来源和已保存的根统计；报告只保留了推理数值相等布尔值，未保存原 logits/probabilities/value，因此独立审查没有重算这些数值。详见 `PERSISTENT-INFERENCE-V2-LIVE-REVIEW-20261119.md/json`。

## 八局已启动，尚未完成

新根为 `working/tmp/high-level-ai-20261117/native-pv-followup-10h-1795097873219/screen`。固定 b76 对父 d0 和 M3、两个新四动作前缀各换座，共8局；使用原 v6/V1 transport，不因 V2 提速样例改变棋力比较条件。Native内部最多7.5秒，M3实际内部最多5秒，外限十秒。

job SHA `21c35d2d67f1c65c9cd6bcf17b14f1e0db7551361f438c1a5c8a4be4271c34b4`；config SHA `a31a883c0317448b57a006a1bfda29d51943d54c80bd22a258c0830a0e7bff41`；openings SHA `b7f138d7d2e4546ff8dfd93a5fce6bfd8e648406673657a1b940ba2470eb7c06`。独立启动审查核对了赛程/来源/截止/输出范围；实际原生终局重放将在全部完成后进行。

启动后真实 CIM 与持久进展确认 supervisor28320、worker43304，初次1attempt/0异常。22:39第一局已经自然结束：b76执黑以5:49输父d0，54自主行动；其余赛程继续，不挑胜局、不换模型。尚无完整八局强度结果。

新 AtLogOn 任务已注册并读回，限定新 job/窗口、保留暂停停止标记；实际 CheckOnly 返回 `BLOCKED_SUPERVISOR_LIVE`，未重复启动，没有实际登出/登录演练。

临时防待机首次启动在生成状态前退出，原错误日志保留：后台 PowerShell 未识别 `Get-FileHash`，具体模块自动加载原因未确定。只修改两个新外围 guard 为 .NET SHA256 文件校验，确认原PID已不存在后，另日志启动新PID35016；实际状态为ACTIVE、System/Execution请求成功、Display=false。不修改活跃 arena 或旧文件，不改电源计划、不阻止主动休眠；master/ALLOW-SLEEP或总截止释放。

全部原始状态/日志留本地。代码、窗口补充、启动审查、来源和紧凑收据入Git；训练、工程、独立强度、恢复、手机和产品准入仍分别记录，总Goal active。
