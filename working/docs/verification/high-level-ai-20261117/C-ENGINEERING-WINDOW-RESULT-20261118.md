# 新增十分钟窗口：合成恢复与正常 trained 数值检查

用户已明确允许新增最多10分钟本机CPU/GPU工程验证。固定窗口为北京时间 **14:54:52.103–15:04:52.103**（`1794984892103`→`1794985492103`），没有修改原首夜截止。窗口已关闭，最后数值报告于15:01:22.912完成；15:04:51的现场进程检查相关worker数为0，后续没有启动新Torch任务。原始模型、请求、响应、检查点与目录保留在ignored本地工件。

## 实际结果

- **6项合成训练组件测试通过。** 命令 `C:/Users/zcz/anaconda3/envs/rl310/python.exe web/tools/verify_native_policy_value_training_v1.py`，exit0、无signal、外层53.516秒（60秒上限），unittest报告6项/43.081秒。CPU/CUDA × head-only/joint四组分别有干净运行与四个函数注入恢复分支；测试逐字段比较model、Adam、CPU/CUDA及抽样RNG和计数，并比较候选字节。完成态重入在模拟过期且禁止模型/optimizer构造时只读通过、工件字节不变；另覆盖目标/mask、分组、STOP/PAUSE、互斥、损坏及零秒时间片让出。
- **24行正常trained前向对照通过。** 从四组恢复fixture各取一个两步合成训练候选，在三输入上分别运行Python CPU/CUDA与正常JS参考；每个候选都实际覆盖非零value。三个输入中一个为合成观察、两个来自既有原生g5开发fixture。容差预先设为`1e-4`；最大logits误差`1.18724e-8`、概率误差`3.60905e-8`、value误差`7.94565e-10`。

两项证据分别见 [合成测试收据](c-engineering-window-20261118/synthetic-fixture-receipt.json) 和 [trained前向汇总](c-engineering-window-20261118/trained-parity-summary.json)。[冻结窗口协议](c-engineering-window-20261118/protocol.json)记录授权、固定起止、原首夜截止、命令、源/运行时hash及单worker上限。前向helper绑定本窗口截止，只用于这次冻结数值检查，不是通用生产训练入口。驱动源码另存task目录用于审核；其归档发生在执行后，不能冒称执行前已有驱动自身hash封口。

## 可以支持与不能支持的结论

这些结果支持相应**合成g5工程范围**内的恢复和正常非零value跨语言数值。测试使用手造的元数据和目标，并没有经过原生准备器；不能把它们当合法生产训练集或新产品AI。保留的中断分支目录已恢复到完成态，没有独立封存每个注入瞬间，因此静态审计不能仅从最终目录重建全部中断过程；实际断言和收据是对应证据。它们也不是独立supervisor下的进程树强杀、断电或自动登录恢复。

独立Terra只读核对了协议、七项测试来源、四候选与四个请求/响应引用、三输入来源及24行索引。用保留JS value独立重算了value最大差；原始JS logits/prob向量未随汇总保留，因此那两项最大误差属于原驱动断言记录，不是独立再算。详见 [独立审查增量](C-RELIABLE-TRAINING-IMPLEMENTATION-REVIEW-20261118.md)。

接下来必须接通真实原生prepare→Python worker→正常JS及独立监督。当前已静态确认一个首次启动接口冲突：supervisor先创建runRoot，而新preparer的fresh路径又要求独占创建同一目录，实际首次监督启动会EEXIST；尚未修复验证，不能据已有B监督代码称C已可长期无人值守训练。随后还需真实强杀/暂停/恢复门、g11采样/搜索成本、独立棋力、iPhone与真人盲测。当前没有新的g11产品模型、棋力提升或发布结果。
