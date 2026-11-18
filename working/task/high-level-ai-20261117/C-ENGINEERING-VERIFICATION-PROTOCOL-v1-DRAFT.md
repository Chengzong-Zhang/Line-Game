# C 训练组件：下一计算窗口的有界验证清单

2026-11-18。**待追加预算决定，尚未运行 Python/Torch 验证。** 原首夜计算截止 `1794981188343` 不变，原 data/fit/eval 不重启。本清单是新开发组件的工程检查，不是第三轮产品训练或棋力评估，也不授权发布、推送或付费。

## 请求的具体范围

新增一个最多10分钟的本机工程验证窗口，使用既有 RTX 4060 Laptop / rl310 环境。先运行下面合成 g5 恢复 fixture；任何验证失败均保留原始工件并停止该阶段，修复后按剩余时间决定是否重验，不能刷新起点。只做合成目标的每小运行最多2个 Adam 更新、CPU/CUDA 的恢复和数值边界检查；不训练或导出 g11 产品候选，不采集生产自对弈，不对局验强，不更换普通AI档位。

运行前重新固定 source、fixture、Python 可执行文件的字节 SHA 以及环境，记录UTC起点、硬截止、精确命令、退出码和每项输出。初始记录仅证明检查启动，不代表通过。单个 worker 建议60秒外部上限；超出则保留失败，不通过延时让它变绿。整个新窗口的起点只能在预算得到明确答复后记录，不能重用原首夜或自行创建新的八小时生产额度。

```powershell
& 'C:/Users/zcz/anaconda3/envs/rl310/python.exe' 'web/tools/verify_native_policy_value_training_v1.py'
```

当前训练器 SHA-256 `7de165f5c6bc5af9d243fdfb3218ee51a74f72e792aea558459280f37862c21b`；恢复 fixture 在总控将临时目录改为保留审计工件后为 `2329af5b978b28905afa70dab707c50abd6ff319155e9a0fd64011d3544812e1`。执行时必须核对最终 Git blob、工作字节与本轮冻结源一致，不能沿用旧 fixture hash。根目录、checkpoint 和输出都保留在 ignored `working/tmp/native-pv-test-only-*`，失败也不自动删除。

## 要回答的问题

1. Python 对 manifest/index/record、mask/target、同 split 重复、实际跨 split 公共 genesis 与非共享 validation 的检查能否实际运行；错误来源、状态、配置、checkpoint、进度是否拒绝。
2. head-only 是否保持原20张策略参数逐元素不变，joint 是否按各mask有效数单独求均值；禁用value权重是否不能误标已训练。
3. 四个持久化边界的函数异常注入后，恢复结果是否与干净运行逐字段相等：模型、Adam、CPU/CUDA及独立抽样RNG、计数、候选。尚未提交的 optimizer 更新允许从上一提交点重做，已提交更新不得重复。
4. COMPLETE再次验收是否不构造模型/optimizer、不评估、不改写checkpoint/progress/candidate，且可在旧deadline之后只读核验；损坏已有成果必须拒绝。
5. PAUSE/STOP、OS互斥、零秒时间片的step0让出与剩余绝对预算，是否与源码契约一致。

该 fixture 的原数据元信息是合成的，没有走原生准备器，不能当合法棋谱、完整规则或真实生产数据闭环证明。即使全部通过，也只完成这一层工程检查。随后另立实际 g5 原生准备器→Python worker→正常trained JS加载与同输入数值检查、独立supervisor/Windows guardian的真实进程强杀、暂停与恢复；这两层尚未实现完整执行协议，不能在此时宣称长期生产任务已准入。

剩余时间可用来检查保留下来的合成候选正常非零value数值，但须另记确切输入/源与结果；不把合成fixture封装为正式模型。预算窗口结束后，继续源码/文档及普通开发回归；任何新的长采样、训练和评估规模继续先按实测和恢复门准备具体协议。

## 实际追加决定与结果（保留以上原草案）

用户随后明确允许最多10分钟工程验证。已另行冻结14:54:52.103–15:04:52.103，六项合成CPU/CUDA恢复及24行正常trained数值全部通过，窗口已关闭；没有第三轮产品训练或棋力评估。原草案保留，具体执行、源hash、边界和未完成门以 working/docs/verification/high-level-ai-20261117/C-ENGINEERING-WINDOW-RESULT-20261118.md 及其原始协议/收据为准。
