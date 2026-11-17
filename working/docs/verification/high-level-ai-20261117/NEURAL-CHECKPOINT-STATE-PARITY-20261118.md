# 中断恢复后实际保存状态的独立逐字段比较

三组独立有界监督检查均退出 0、COMPLETE/1、EQUAL：`a0065ab2` 夹具的 CPU clean/恢复、CUDA clean/恢复，以及消费者判重修复后最终入口的 CPU clean/恢复。构造与监督总墙钟分别为 8.221、7.609、7.730 秒。每组限定总 60 秒、worker 50 秒，无自动重试；没有重新训练、教师搜索或对局。

独立 Python 检查器严格核对原始文件 SHA、Python canonical 外层封口与 payload SHA，以 `torch.load(weights_only=True, map_location='cpu')` 读取实际 checkpoint。逐字段检查 identity、step、model、optimizer、cpu_rng、cuda_rng、generator_rng；所有字段内容均相等，包含容器类型、tensor dtype/shape/layout/grad 和 `torch.equal`。每组实际比较 20 个 model tensor、60 个 Adam tensor，加 CPU 与 generator RNG；CUDA 组另含 CUDA RNG tensor。CPU/最终CPU每组共 82 个 tensor，CUDA 为 83 个。比较的是同设备 clean 和恢复后的保存状态，原始序列化文件各自保存哈希。

每组先在内存深拷贝中更改真实 Adam `exp_avg` 的一个元素、generator RNG 的一个字节，两项负例均被拒绝；原始状态与完整深拷贝再次比较相等，原 checkpoint 字节在检查前后也未漂移。这补足了此前仅权重一致及字段存在的证据范围；两个 g5 样本仍不能代表生产数据覆盖或新棋力。

原始目录为 `working/tmp/neural-state-comparison-20261118/run-53ac6e8ce34d491486fbc3454c8b6da3/`。复现：`node web/tools/verify-neural-checkpoint-state-20261118.mjs --pair baseline-cpu --run-root <全新绝对working/tmp目录> --python C:/Users/zcz/anaconda3/envs/rl310/python.exe`，随后 `node web/tools/supervise-ai-experiment-20261117.mjs --job <该目录>/job.json`；另两组 pair 为 baseline-cuda、final-cpu。比较器只针对记录过的夹具配对，原始 checkpoint 保留本机。

紧凑 JSON 保存三个已封口比较结果、源与双方 checkpoint/payload 哈希、job/guardian/退出收据及负例。登记的 12 个进程在单次只读快照中均不存在，见 `NEURAL-CHECKPOINT-PROCESS-AUDIT-20261118.json`。先前 29 阶段和九阶段记录原样保留，本报告作为后续补充。真实 g11 采样/拟合、独立棋力、浏览器和手机验收继续待做。
