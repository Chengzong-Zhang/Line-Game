# 续跑拟合：独立终态和来源核验

2026-11-18 10:29（北京时间）。**结果：`PASS_METADATA_AND_SOURCE_HASHES`。** 监督器和 progress 均记录 COMPLETE；120 个准备样本与 1000 次更新完成，候选身份和数据来源相符。候选仍为实验性拟合结果，`runtime_admitted=false`，本核验不证明棋力或产品准入。

## 数据与来源

冻结 preparation、ready、job 和 launch 的哈希及身份一致；逐文件核对 **1181 个冻结来源**、按监督器的路径键和顺序重算 **1181 个 identity 文件**，得到监督身份 `57deed4c0760b16a9b50d4234578379f3b445c8102416a9c01f100f611cb517c`。fit receipt 里的 19 个训练来源哈希也与当前文件一致。parent-import 已纳入冻结来源：其前 40 条与数据 campaign 的合格结果及 `RECOVERED_SAMPLE` 记录相符，旧数据未被说成新搜索。数据 campaign 本身的更完整独立核验见 [数据证据报告](CONTINUATION-DATA-INDEPENDENT-EVIDENCE-20261118.md)。

对 120 个准备单元逐个核对 checkpoint、receipt、样本哈希与身份、拆分、来源状态哈希、原始 `qualification.search` 和合同，得到 train 96、validation 24；其编码本身没有重新生成，也没有重新运行教师。progress 与 supervisor 记录完成 120/120 样本、1000/1000 更新，progress units 为 1120，监督器一次尝试、零异常退出。

## 候选、检查点与环境

候选原始文件 SHA-256 为 `fb8dc0fda61c9b35a0fe6cc6c034a3cc2a6e6a90d66afffa498ee0d36b4d975b`，与 receipt 一致；候选 body 和检查点 body 身份均为 `081b3b91229f04610c00c76679358f94398ae187f33f77e78fec760936640896`。核验器对两个封套**按文件实际存储的 body 原始字节**计算 SHA，并对 checkpoint 的 base64 payload 解码后计算 SHA，均与封套记录一致；未调用 Python，也未重新用 Python 浮点规范化器序列化。

检查点 payload 未用 torch 解码：其中的模型张量、优化器、随机数状态、内嵌 step，以及候选与检查点权重是否逐项相等，均未独立检查。进度中的 1000 次更新来自已核的终态记录，不是对 payload 内嵌 step 的独立解码。本次也没有重跑中断恢复测试。

冻结命令与候选配置一致：`relation-policy-g11-v1`、CUDA、1000 更新、batch size 16、seed 20261118、学习率 0.001；标签复核预算为每条最多 1,000,000 节点、45,000 ms。候选记录的环境为 Python 3.10.20、PyTorch 2.7.1+cu118、CUDA 11.8、cuDNN 90100、RTX 4060 Laptop GPU；所记录 Python 可执行文件哈希与冻结命令所指文件一致。这是产物记录的环境，不是重新启动环境测试。

候选记录的训练损失为 **0.737071**，验证损失为 **4.752995**。两者差距较大，应保留以供后续分析；它们是对这些教师标签的拟合指标，不能直接换算成棋力或泛化结论。

## 时间与进程证据

worker 启动收据为 09:47:47.424，退出收据为 10:23:03.552，退出码 0、无 signal 或取消；监督器 10:23:05.881 记录完成。退出时间早于监督器截止 11:47:42.801、拟合截止 11:53:08.343，以及总截止 13:53:08.343。

收据中的 Node worker 为 PID 38032，冻结 job 记录了数据目录、训练入口和实际参数。10:29:08 的 CIM 快照中 PID 38032 和 57100 均无结果；进程退出后无法仅凭此快照独立核实历史 Python PID 57100 的创建时间、命令行或父子关系，因此不以 PID 是否存在作为身份或退出的单独证明。完成判断依据相互对应的监督器、worker 退出收据、progress 和拟合收据。

[聚合证据 JSON](CONTINUATION-FIT-INDEPENDENT-REVIEW-20261118.json) 的 SHA-256 为 `88195e1d24430c6ccf1c019eebe90f24aaef491e1d769b28825a92f7a3c51434`，其中列有候选、检查点、payload、数据 manifest、parent-import 和 preparation 等紧凑哈希。核验仅做文件和进程只读检查，没有运行 Python、torch、教师、模型推理或训练。
