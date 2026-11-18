# 第二轮标准盘已完成结果

第二轮真实数据、120条消费复核、CUDA 1000更新和16局开发对照均已完成。新候选SHA为 fb8dc0fda61c9b35a0fe6cc6c034a3cc2a6e6a90d66afffa498ee0d36b4d975b，继续 runtime_admitted=false。旧16局4胜12负，新16局7胜9负；全部自然终局，665实际行动、681持久单元，原生重放PASS。Minimax3、GAIL、Greedy、MCTS200分别2/2、2/2、1/3、2/2，顺序为胜/负；黑方4胜4负、白方3胜5负。

120条数据为96训练/24开发验证。旧40逐字节采纳；188次新搜索产生80合格和108无标签，另5配额跳过、131未处理。训练CE约0.73707，验证CE约4.75300；最佳集合命中85/96与9/24，验证KL约4.45928 nats。旧8验证与新24验证不同，平均loss不能直接作配对改善结论。数据、模型和更新数均有限，尚有明显泛化缺口。

124组同输入JS/Python F32数值检查PASS，max logit误差 0.000009478250510674968、概率误差 7.016752256450154e-7。120个打包Node状态/全logits比较通过，四个错规则、缺历史、重复grid及根身份负例均拒绝。它们不证明独立规则实现或棋力。独立fit审查仅核文件封套、来源、base64 payload hash及元数据，没有torch解码模型/Adam/RNG内容。

已知错误PASS局面中，旧模型P(PASS)=0.6564950005，选PASS；新模型P(PASS)=0.0147520620，选[8,1]。新选择的有限教师根值[0,0,0,0,0,0,0,4,5]避开原PASS首维-1，但teacher target仍为0；唯一最佳[8,0]的末维为6。没有证明换落点后全局必胜，也没有证明PASS策略普遍修复。两训练集均无该精确完整状态重合，但这是已观察开发诊断，不是盲测。

评估器中候选384个动作的返回p95/max约239.69/284.08ms，接受p95/max约255.71/305.74ms。记录无非法、超时、失败或截断。候选裸argmax，对手走AIWorker公共战术外层、搜索预算不同，不能称公平算法对照。6局旧负变新胜，3局旧胜变新负；两已看开局不能推断稳定优势。

原始结果与全部输入SHA见同名JSON。确切重放命令：

在本工作树运行 `node web/tools/verify-ai-baseline-screening-20261118.mjs --config 'working/tmp/high-level-ai-20261117/arena/relation-development-plan-FxiS9j/config.json' --checkpoint 'working/tmp/high-level-ai-20261117/continuation-standard-g11-20261118-eval-v1/checkpoint.json'`，exit0。

确切诊断命令：`node web/tools/compare-relation-pass-regression-20261118.mjs --old-fit 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/high-level-ai-20261117/night-standard-g11-20261118-fit-v1' --new-fit 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/high-level-ai-20261117/continuation-standard-g11-20261118-fit-v1'`，exit0；首次误用相对路径被参数校验拒绝，改绝对路径后执行，未绕过验证。原生重放首次stdout未持久，第二次相同只读检查用于保存证据，未重跑对局。

真人盲测、iPhone离线完整10秒、独立留出和扩展模式均未验收。Goal保持active。

范围补注：上述120状态的打包Node比较对应中间包 `36809899d6c4b06f10525ed04020070f804b1178294a8b373a45f9c6b85e6ebf`。最终 `f30ea250…` 仅再改两处终局恢复文案，没有声称重新执行该120状态比较；最终包另有完整资源身份与浏览器/导出重放证据。
