# G：独立反方审查

## 范围与次序

基线 `2c23aeab60c38628fc077186b1fd50dd38f014c2`。先独立读取源码、`baseline.json` 与原有 `verify-root-stability.mjs`，向总控报告初判后，才读取 B/C 和任务账本。本审查为本任务内部复核，不是外部同行评审。尚未独立运行探针；B 的 10 手记录是其他审查者的合成结果，待最终测试收据核对。

## 初判与挑战

1. **高风险 API 契约缺陷，产品路径影响受限。** `web/web前端/RootStability.js:43–49` 总是以 `initialRoots` 为永久根；`GameEngine.js:2668–2680,3027–3037` 允许移动根并替换当前根。初始根在移动后仍是己方节点时会被错误认证。B 报告 gridSize=5、2 人、territory-v3、relocate 的合法行动序列：B `[0,3]`，W `[0,4]`，B `[1,2]`，W `[3,0]`，B `[2,2]`，W PASS，B `[2,0]`，W `[2,1]`，B `root_relocate [0,3]`，W `[0,1]`；其称最后旧根 `[0,0]` 被吃、非终局。证书应在最后一手之前直接断言，最后原生落子成功及旧节点消失亦需断言。原 `tests/verify-root-stability.mjs:34–67` 只在固定根短前缀逐个检查一步落点/PASS，不能证明可移动根或无限未来。当前 `AIWorker.js:339–341` 跳过 root-v2 overlay，拓扑构造拒绝 root-v2，故不得宣称已有线上 root-v2 产品决策受影响。固定双根和仅追加根模式不可因这个反例一概视为不安全，但它们与拓扑仍须各自验证适用前提。
2. **空结果与 PASS 区分。** 基线 `OnlineApp.js:4173–4208` 对部分普通策略空结果自动 PASS，multiplayer/topology-generic 已报错。建议修复保留后者的失败关闭及旧 generic 真正无动作兼容；要求请求身份有效、非终局、原生 `_hasAnyNonPassAction(actor) === false`，含 root action (`GameEngine.js:2691–2702`)。检查失败、缺方法、异常、不合结构的消息均不能变 PASS；合法显式 `{type:'pass',point:null}` 应继续经 controller 执行、检查成功。正常引擎于 `GameEngine.js:2725–2747` 已自动处理无动作玩家，因此人工恢复/构造 fixture 不应冒充自然出现的常规对局。
3. **多人和教师边界。** `TopologySearchAI.js:129–140` 的 Max-n 根据当前行动者自身分量选后继，同值保留遍历首项，其他人的回传依赖 tie-break；`57–77` 终局 `DRAW` 的个人效用不等同所有人同值。`DefensiveTrainingTeacher.js:141–179` 则为 paranoid 和每根全窗口，超时无标签；结果只在指定叶估值、深度及备份假设下精确，非实际对手合作、最终胜率或战略最优。深度计数/最大访问深度不是逐路径每位对手实际行动两轮的证据；终局提前结束应单列。`defensive-training-data-v1.mjs:51–61` 使用原生引擎重新检查根合法集合，不能误称仅校验教师自身列表；递归候选仍依赖 `MultiplayerSearch.js:25–44,55–60` 预筛与原生等价，须独立对照。
4. **数据划分风险，非已证泄漏。** 生成器 `defensive-training-data-v1.mjs:74–81` 排除 `JSON.stringify` 完全一致的状态跨 train/validation；不同键序、语义等价序列化及同对局相邻状态未必被分组。消费端 `train-defensive-policy-v1.mjs:11–32` 校验样本身份和来源，但未做跨 split 语义去重。没有本次真实数据集，不声称已发生泄漏；验证损失也不足以证明棋力。
5. **运行版本与预算。** `baseline.json` 仅对所列资源归一化 query/CRLF 进行比较；不能外推完整发布和 bundle 等同性。工作树修改必须同时检查真实加载图、打包内容和散文件哈希。超时、浅迭代、合法 fallback、深度完成及标签资格分别报告；不可将局部搜索或已运行进程称为完整搜索或棋力验证。

## 最终实际版本复核

**结论：在本次限定范围内未发现尚未解决的阻断性问题。** 这是内部静态复核与收据核验，不是独立重新执行所有验证，也不是棋力、发布或全平台验收。以原始提交 `2c23aeab60c38628fc077186b1fd50dd38f014c2` 到实际提交 `b4f0689d4291a4cd9295163d6401aff7892355f2` 的三文件 diff 重新检查，而非仅复述候选设计。

- 已解决 P2 — `RootStability.js:43–60` 对 relocate 无论移动前后均拒绝提供完整证书，并返回原因与空集合；`RootTacticalOverlay.js:13–16` 的直接入口也拒绝该模式。固定、多根新增及拓扑不被一概屏蔽。本次实测是一个可重放合成 witness 与既有有限回归，并非无限局面证明，也没有证明全部模式下证书所需的所有规则不变量。
- 已解决 P2 — `OnlineApp.js:4179–4215` 区分显式 PASS、结构缺失、非空动作与空数组；旧接口空数组仅在非终局且原生 `_hasAnyNonPassAction(actor) === false` 时调用 controller，既保留旧兼容，又包括根动作。异常或缺少方法经原有 catch 暂停和保存。multiplayer/topology 保持空结果报错。受控的无动作场景不等于自然可达的无动作棋谱。
- 身份核验：最终三源码 SHA-256 分别为 OnlineApp `8fd1d69a80a15a8d28af73b6f4ea5a29ae2bc1f1da65ab2642b88e66cf5120e6`、RootStability `6975cc6766391132c83fda6c99afae3cda2d4cae2ecaeba7aed5b668c5a58183`、RootTacticalOverlay `8b9a9548e7fe91e8c2cdcf631b63b57cdab059f4be9aee6749b47809a00f9b38`，均与 `F-results-final.json` 一致；浏览器收据的 OnlineApp hash 也一致。三个新增测试及 runner 的实际 hash 与 F 最终收据一致；浏览器脚本当前 `c255cfe81eaa6ad76682e682f6c91d076697218d97c3733ec1e79be9368b2a32` 与 `browser-result-verified.json` 一致。
- F 最终收据 13 项检查退出码均为 0、无超时；新增 root-only 用例现在只替换 `_hasValidMoves`，根动作枚举及总判断使用原生实现，并明确限制为受控替身。强制无动作分支也为受控 stub；多人与拓扑用例实际断言策略路由。先前错误的“根移动立即吃掉旧根”和“移根前仍应发证”断言已修正，基线日志的红测真实命中错误证书；空结果基线首次失败只覆盖 missing moves，后续载荷是最终通过阶段才执行。
- `browser-result-verified.json` 的四个受控结果分别覆盖桌面和窄屏双人 depth-2 Minimax 空 RESULT 与显式 PASS。空 RESULT 时原状态保留、暂停及保存；显式 PASS 与独立引擎参考状态一致。两条真实 Worker 各执行一次动作：Minimax 的实际 Worker 是 `AIWorker.js`，未用 fallback；三人 Hard 为 `multiplayer-hard-v1`，实际 Worker 是 `MultiplayerHardWorkerEntry.js`，保留已完成的 base-policy 候选（`usedFallback:true`、`decisionSource:fallback`），不是超时进度兜底，两次均非 partial 且无超时保护触发。受控脚本替换 Worker 结果，真实 Worker 样例只是一手，不代表正式完整对局。
- 路由边界：`LocalAIWorkerFactory.js:7–20` 随 `explicitTurnOrder` 选择源入口或冻结 bundle；本次真实 Web 新局有显式顺序，Hard 实际走源入口。未显式顺序的适用引擎上下文仍可走冻结 bundle；其 hash 被记录并不意味着本次浏览器已运行该分支，亦不意味着全发布包一致。

**审查过程中纠正的验证错误。** 初版稳定性测试将旧根误判为在迁移动作时立即消失、并要求迁移前发证；经纠正后保留十手 witness。另一个 root-only 测试起初仅替换 `getLegalMoves`，但真正的 `_hasValidMoves` 不调用它，无法排除普通落点；最终改为只 stub 后者。浏览器早期脚本曾路由到没有本次变化的多人 Easy，并误设 PASS 后 turnCount、遗漏真实 Minimax depth；均重新绑定路由和原生 PASS 参考。R9 将 PROGRESS 可用性误判为最终采用，后续一份 receipt 又漏识别 Hard 的 `usedFallback`；最终 `browser-result-verified.json` 分离过程候选与实际结果，并保留该 Hard 结果的 base-policy 来源。失败/旧收据不能冒充最终通过。

**残余风险与边界。** 现有测试不是用户真实失败棋谱、完备多人战略树或性能硬上限。必要牺牲、长期布局和第三方受益尚无完整终局 oracle；教师逐路径各对手实际行动次数尚未得到证明，递归候选预筛与原生全合法动作的等价亦需独立验证；数据分组与训练验证需防关联泄漏。任何当前受限证书、有限深度及有限行动对照都不能推导棋力提升、永久无敌或产品训练准入。浏览器测试是本地隔离 Chrome 环境与模拟窄屏，不是线上部署、微信真机或跨端联机验证。


**抽象策略补充核验。** 只读核对 `verify-ai-abstract-strategy-cases-20261117.mjs` 与 `abstract-strategy-results.json`：源码及教师 SHA 相符，三个案例的数学比较、冻结预期与记录输出一致；第二例的六步终局值是预先指定的抽象值，并未执行六层搜索。它们仅说明在所给向量或效用假设下可能出现偏好分歧，未证明任何原生 LIFELINE 状态可达，不是战略 oracle、独立留出棋力测试或原 13 项回归的一部分。
