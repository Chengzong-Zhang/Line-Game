# 产品规则合格教师校准：一条成功、一条未完成

本次是两个预注册输入的成本与数据链路 pilot，没有拟合或棋力结论。g11 双人三角、territory-v3/classic、duel-first-unprotected-v1，输入来自普通 GameController 原生创建与合法行动。每输入搜索三十秒/一百万节点，消费复核四十五秒/一百万节点。

第一条 train-left-root 保存完整合格标签：23 个合法根含 PASS、75526 节点、实际深度及最大 ply 均为 4，搜索 29283.2751 ms。已访问非终局叶的双方最小实际行动次数均为 2；原生提前终局叶如实记录，并以精确终局值停叶。样本 SHA-256 为 `cbefd88543d2b9e252cb2b2baea6194d7856ae97496bf44a7b482de600d96340`，原字节位于本地忽略目录。

第二条 validation-left-diagonal 搜索三十秒后仍未完整：64357 节点、17 根完成，原因 TIME_BUDGET，不产生标签。已保存第一条与失败现场，但没有 COMPLETE_DATA_NOT_TRAINED manifest。不能把它称为两条数据集、代表性每小时产率或模型训练成果。

旧 generic supervisor 未识别 producer 的 NO_LABEL_INCOMPLETE_SEARCH，终态为 FATAL、错误 Invalid worker progress contract；该目录及退出证据保留，不原地改写或续跑。后续提交 `28eef343` 已按实际 producer、冻结输入/命令、退出码 78、封口和新鲜失败证据识别 DATA_INCOMPLETE，并通过专门短回归。它修复监督解释，没有补全第二条数据。

原始 run 为 `working/tmp/high-level-ai-20261117/teacher-product-calibration/qualified-data-LhaJfI/`。协议见 PRODUCT-TEACHER-CALIBRATION-PROTOCOL-v1.json；紧凑结果 JSON 保存输入、样本、检查点、失败、监督和退出收据哈希。总控本次仅重新读取保存字节并校验样本封口，没有重跑教师。下一步先验证逐输入连续采样、失败分母和完整恢复，再按总造数/复核/拟合成本安排首夜窗口。
