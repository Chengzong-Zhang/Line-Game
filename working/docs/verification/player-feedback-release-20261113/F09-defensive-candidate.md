# F09 有界一回应防切候选

## 修改与适用范围

`TopologySearchAI.js` 在完整完成第 1 层后，利用同一总时间、节点预算检查下一实际行动方的切断与 PASS。保留全部合法根、完整规则、永久根、行动顺序及 Superko 历史。`stabilityWeight` 保持 100。

只有在候选的完整切断/PASS 检查结果严格支配当前首选的材料风险时，浅层首选才被替换。材料取实际规则执行后的本方节点数与点线覆盖数。一般空点、对方己方线插点保持本方材料，域缩减依据 `_addNode` 中删除本方路径需要落在本方既有 LINE 的实现。

基线实际达到 `RootStability` 证书的节点与覆盖共同下界时，可提前结束其材料检查。此时材料极小值已精确，`cutPassOutcome` 保留已观察上界。替代候选仍须完成自身切断/PASS 域验证并支配该上界。已出现劣于或完全等于该比较界的候选可单调淘汰。超时中的未完成候选丢弃。

`searchInfo.cutSafety` 单列域、比较进度、候选检查完成情况及是否实际应用。`terminalReplyCoverage` 固定为 `cuts-and-pass-only`。非切断扩地也可能触发自动跳过终局，专项已加入真实 2×2 多根合成反例。完整第 2 层及更深 Max-n 迭代一旦完成，继续使用完整迭代结果。

这是一回应防切偏好。相同总预算中增加战术核验可能挤占深层迭代。下面逐例记录实际完成层数，棋力与多人完整轮次仍需独立评估。两份原始棋谱均未保存 AI 档位，当前探针无法追认玩家原 AI 配置。

## 真实 B 棋谱

输入 SHA256 为 `0c037b49ac5d32fc123d2e7c685d9416c7ba1c34ef3ba50a6902ff53e1727afc`。保留原 `simple-rays-v3` 与事件承诺，前缀 26、38 的完整状态哈希均匹配原谱。

四路分别为 Web 搜索、实际 Web `AIWorker` handler、Mini 搜索、实际 Mini `worker-runtime` handler。handler 在 Node 内调用实际生产函数，线程通信及设备行为由其他验收负责。每路请求总预算 3000 ms，请求深度 3。

| 前缀 | 四路选择 | 实际完成层数 | 全合法回应审计 | 最坏剩余节点/覆盖 | 最坏正式面积分差 |
| --- | --- | --- | --- | --- | --- |
| 26 | `cv:62` | 四路均 1 | 14 个 move/PASS，全部执行 | 3 / 5 | -45 |
| 38 | `cv:36` | 四路均 1 | 9 个 move/PASS，全部执行 | 2 / 2 | -58 |

前缀 26 旧首选 `cv:53` 的完整 20 回应审计结果为剩余 2 节点、2 覆盖，最坏正式分差 -56。候选 `cv:62` 最大节点损失由 9 降至 8，最大覆盖损失由 21 降至 17。此前将权重从 100 提高至 1000 的探针保持旧首选。

前缀 38 全根穷尽一回应均有最坏分差 -58，当前候选保持 `cv:36`。本局面的防守余地仍受已有失势结构约束。

最终四路请求耗时约 3016–3045 ms，全部实际完成第 1 层。时限在原子规则计算之间检查，耗时包含少量越界。四路动作均在完整原状态的隔离引擎中验合法，直接搜索前后完整源状态一致，Mini 生产 handler 另外核对内部状态哈希。Mini 冷入口在首轮尚选 `cv:53`，该失败与源码变动已保留在 `F09-defensive-candidate-iteration1.json`。最终轮通过并绑定稳定源码。

证据包括 `F09-defensive-candidate.json`、原基线 `F09-tactical-probes.json`。真实输入与详细临时探针保存在 ignored 工作目录。

## 完整小盘对照

两局使用同一个 6×6 环面、显式 `simple-rays-v4`、相同完整根与历史规则。共用当前规则引擎，只交换当前搜索与 `9472c4a6` 搜索的先后手。每步 150 ms，请求深度 3，总量上限 60 s、每局最多 100 手。实际两局共约 9.1 s。

| 候选执方 | 终局 | 手数 | 正式比分 BLACK–WHITE | 候选覆盖最大单手损失 | 旧搜索覆盖最大单手损失 |
| --- | --- | --- | --- | --- | --- |
| BLACK | 自然终局，平局 | 16 | 10–10 | 4 | 8 |
| WHITE | 自然终局，WHITE 胜 | 27 | 8–23 | 4 | 6 |

两局均实际应用 1 次防切替换。第一局双方决策均完成第 1 层。第二局候选有 2 次第 0 层、11 次第 1 层，旧搜索有 4 次第 0 层、10 次第 1 层。单次决策实测最慢 174.78 ms。每步均检查源状态不变与 canonical 合法提交，原始轨迹增量保存于 ignored `working/tmp/player-feedback-release-20261113/F09-small-games-6x6/`。

另起规则重放逐手核对 16 与 27 组 pre/post 哈希、最终完整状态、终局和赢家，均通过。`F09-small-games.json` 保存来源哈希、两局紧凑结果及另次重放收据。这个两局小样本只支撑本次闭环与局部行为诊断。

## 回归

`F09-regressions.json` 记录 8 条命令。旧 `9472c4a6` 搜索运行新专项出现预期失败，当前专项和六条既有 Web/Native 命令全部通过，Mini 合并测试为 12/12。

新专项包含合成局面覆盖最小值 14→16、全合法回应对照、完整第 2 层结果接管、极小节点预算、完整状态/方法恢复及非切断自动终局域说明。Web 与 Mini 镜像保持既有 import token 和 `hasOwnProperty` 宿主适配。

```powershell
node web/web前端/tests/verify-topology-cut-safety-v1.mjs
node --test wechat/minigame/tests/topology-cut-safety.test.mjs wechat/minigame/tests/topology-state-worker.test.mjs wechat/minigame/tests/topology-round5-adapter.test.mjs
node working/tmp/player-feedback-release-20261113/player-original/verify-defensive-candidate.mjs
node working/tmp/player-feedback-release-20261113/player-original/verify-small-games-6x6.mjs
node working/tmp/player-feedback-release-20261113/player-original/audit-small-games.mjs
```

最后三条依赖本机授权的原始材料、隔离旧源码及 ignored 临时脚本。版本控制保留源码、测试与紧凑证据。最终真实前缀探针、回归和完整小盘对照的源码前后哈希全部一致。
