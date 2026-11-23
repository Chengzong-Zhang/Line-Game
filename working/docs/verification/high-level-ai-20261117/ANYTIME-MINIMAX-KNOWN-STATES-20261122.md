# 截止预算内逐层搜索：两个真实局面机制验证

旧经典双人Minimax在有限deadline下直接搜索请求深度，未先获得较浅完整层；可选的旧iterativeDeepening是无deadline时小盘的额外加深，不适用于当前G11路径。新增隔离native-anytime-minimax-v1从1逐层加深，仅整层完成后替换排名，深层超时保留上一层。未改冻结AIEngine/AIWorker、训练、原32局及父8局。

本次预先固定同一个已见开局的两个状态，请求深4、每请求1000ms，两状态按相反顺序比较。只运行规则与搜索，没有模型或训练。两种方法均沿用旧算法的最多20个合法落点加PASS及子树候选限制；“完整层”不是全部合法根的教师证书。

| 已知状态 | 方法 | 实测ms | 完成深度 | 返回落点 | 返回完整层 |
|---|---|---:|---:|---|---|
| opening-only | anytime | 1000.34 | 2 | 0,6 | true |
| opening-only | legacy | 1000.12 | 0 | 无 | — |
| known-loss-before-action-17 | legacy | 1002.12 | 0 | 无 | — |
| known-loss-before-action-17 | anytime | 1001.50 | 2 | 0,3 | true |

两个状态新版均完成深1/2后在深3中断，保留深2结果；旧版直接深4在本次预算下没有返回动作。所返回动作已在独立原生clone再验合法，输入状态前后哈希一致。单次操作合作式计时，实测有毫秒级超出1000ms，见JSON；不作硬实时保证，也不证明完整对局更强。G5/合成测试另覆盖PASS、自动skip、取消/异常、完整初始根与自定义位置、clone身份不符和异常时钟拒绝。

集成审查发现首个草稿误用旧saveState作跨引擎克隆；该旧helper用于同一引擎的可变状态回退，不能代替包含immutable初始设置的完整clone。已改用_captureReplayState/_restoreReplayState并核对serializeEngineState及custom flags；只有修订后的模块SHA 1f15b378971f712b777c3feeb07aafb95e641791915718088969e3855075facb用于本次G11运行。原草稿未接入产品或正式评测。

复核命令：node web/web前端/tests/verify-native-anytime-minimax-v1.mjs；有界实证命令：node working/tools/compare-native-anytime-minimax-20261122.mjs。模型/源/配置哈希、局面SHA、层次统计与限制见JSON。该脚本必须在原00:30截止前运行；之后只能读取既存证据。
