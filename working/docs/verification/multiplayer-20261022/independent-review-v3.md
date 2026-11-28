# 多人AI候选第三版独立预审

2026-10-22。结论：下列源码版本的数值等价、完整搜索阶段保留与既有规则回归证据一致，可继续训练资产装配和浏览器验收。本结论不晋升棋力，不批准“困难强于中等”或“终极成熟”的声明。

| 当前文件 | SHA-256 |
| --- | --- |
| `MultiplayerModel.js` | `7813e04ee2d580cd13513288fcdc30ac06bd73794ad106d1b631422ab6ffd79f` |
| `MultiplayerRuntime.js` | `617a9096cdf8d0ac880f039f295ac88087704cabb01c388eb819a289675ff842` |
| `MultiplayerRollout.js` | `e367789674e78af40d39e8ebf7d70d19e2d2456cf80642a2981071d03389ed55` |

困难档在常规多人棋盘以中等档作为可用结果，依次尝试12和24步后续；终极候选以神经网络概率排序根候选，尝试12、24、36步后续。每一阶段只有完整比较全部合法根候选后才发布，未完成的新阶段不能覆盖已完成结果。神经网络仍须等待追加训练、最终资产身份检查与棋力评估。

`rollout-independent-v3.json` 的Rollout源码散列与当前文件相符。其23个局面、365个零步合法根分支与新建规范引擎的面积和价值一致；245步后续与逐个行动方利益的参考策略一致；3–6人终局平分分别得到1/3、1/4、1/5、1/6。低预算有无显式后备走法、未完成第二阶段、非终局/终局评分中断、任意异常后的私有索引及评分方法恢复、调用方状态保留和重复评分缓存检查均通过。报告SHA-256为 `153c8e280ef50811d9c13c20ae354438ebf1325f4794efdbebb8135610dbcb72`；这些检查验证实现约定，不验证胜率或通用毫秒上限。

本次独立重新执行 `node web/web前端/tests/verify-multiplayer-phase-incumbent.mjs`，返回 `PASS_MULTIPLAYER_PHASE_INCUMBENT`。固定局面第一完整阶段相对最初PASS改善0.09118350651672108，第二阶段相对最初PASS改善0.08569796850743377，阈值0.08844073751207743；第二阶段正确保留第一阶段已发布的 `[2,0]`，没有退回最初PASS，且输入状态不变。测试源码SHA-256为 `24bb5dc6f24f10df14decfc060bba90f331307571ce7c47ebd298c847a63ccc2`。

`model-empty-relations-v1.json` 另外绑定当前Model源码：88个实际Python探针加16个边长15局面（12个631节点）验证最终隐藏层、全部落点分数、PASS、价值和合法概率与未优化参考逐位相同；7轮同输入交替Node基准整组中位耗时降低28.15%。原Python特征/概率/价值对齐也通过，详见 `model-empty-relations-python-parity-v1.json`。这项优化未删除合法根候选或非空关系。

已读取当前 `OnlineAppI18n.js`：困难档中文为“推演后续领土变化与各方应对，在短时间内比较走法。”；英文为“Looks further ahead to compare territory and opponents' responses, with a short thinking budget.”。两种语言均已去掉此前对困难档“Minimax剪枝”的不准确描述。其他确实使用Minimax的模型说明保留原名称。该本地化文件SHA-256为 `bdb7920b4a916c647a5e185675349bc8e60bfec7a2b727832484ed893d35365f`。

尚待：最终追加权重及manifest与训练来源、装配回执的身份核对；在新Model/Runtime/Rollout和最终权重组合上重跑浏览器回执及冻结棋力评估。旧browser-runtime-v2的838.8毫秒最大值不能继承为本版测量；其完整阶段比例、回退占比也不能证明本版四档棋力梯度。同步后备策略无法被JS硬抢占，故650毫秒搜索预算仍不是任意状态、设备下的总响应硬上限。
