# V2训练器的实际微型恢复验证

`C:/Users/zcz/anaconda3/envs/rl310/python.exe web/tools/verify_native_policy_value_training_v2.py` 实际退出0，6项测试用时66.458秒。测试复用V1已有的恢复和数值断言，将模块切到冻结V2并显式提供空V8来源列表；新V8真实数据消费另见V8-CONSUMER-20261122。

CPU、CUDA分别运行head_only和joint的两步合成训练。四个注入中断点覆盖初始checkpoint后、更新后提交前、checkpoint后progress前、candidate后progress前。每个恢复分支与干净运行逐张量比较完整checkpoint（含优化器与随机状态），candidate字节一致；root再次直接核对4组共20份candidate，全部step=2且组内SHA一致。

另覆盖PAUSE/STOP、互斥占用、配置/来源/checkpoint/progress损坏拒绝、零秒yield，以及完成后过期时不构建模型/优化器、不改写candidate/checkpoint/progress的只读验收。

本记录证明V2训练器的合成工程恢复，没有拟合本轮真实数据，没有产品模型或棋力结论。测试、来源及各branch候选SHA见同名JSON；原始微型工件保留在本地working/tmp。
