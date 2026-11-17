# 现有 AI 基线筛选协议 v1（启动参数待绑定）

目的：在同一规则、响应限额与预设开局下，对五个现存 model-free 候选相对 Minimax depth 3 作有界 pilot；仅筛选后续研究候选，不声明最强、泛化胜率或产品准入。冻结配置为 `web/tools/configs/baseline-screening-20261118-v1.json`，SHA-256 `fa1033b8b08d4ede858021af1cac2a30503bf3089f85d63fd4a5f28420a35f5c`。源码/权重闭包、提交和绝对截止必须在真正启动前进入单一监管 job 并独立核验；此文件不预先设截止，也不代表已经启动。

规则为双人 g11 triangle、territory-v3、classic。开局 A 为 BLACK (1,0)、WHITE (9,0)，B 为 BLACK (2,0)、WHITE (8,0)；分别与完整原生历史固定，两个开局均非终局，动作均经规则引擎验证合法。5 模型 DQN、SAC、PPO、GAIL、GAN 各在两种开局交换黑白席位，共 20 局；配置内赛程交错模型和开局，每个组合恰好出现一次。两个手工选择开局不构成随机样本，棋局、开局和训练种子不可混称独立样本。

单 run 顺序执行，共同绝对截止最多 60 分钟；进程重启或暂停恢复不得延长截止。双方 profile 内部预算均 5000ms；10,000ms 限制从状态准备到 Worker 响应，含冷 Worker 和模型加载，不包括不可强行中断的同步验收和浏览器绘制。记录验收延迟、搜索部分结果、进度消息、战术覆盖和载入证据；同一响应上限不意味着不同算法使用了相同算力。每局前缀后最多 200 动作，未自然终局则标记截断。

每模型分别记录各开局/座位的自然终局胜平负及原生面积，timeout、identity-error、illegal、error、no-result、truncated、未开始、未完成另列。只有完整自然终局的配对用于成对分析；失败不变成棋盘胜负。单一模型训练来源、两种手工开局与预算内未完成对局都限制结论；不将已有 GAIL 同一空盘 pilot 合并为此协议样本。

启动前门槛：审阅最终 runner 与 verifier，配置及权重哈希与预期一致；冻结 supervisor wrapper、其 source closure、Node 和 Windows guardian 身份；以新 run 目录创建单个 job 并在启动前设置不可延长的绝对截止、去重、STOP/PAUSE、有限重启和无进展退出。已完成短演练包括：v3 显式赛程/开局/篡改拒绝，旧 v1/v2 恢复，以及 v3 真实 DQN/Minimax2 短进程强杀和恢复。后者两局均截断，8 动作 checkpoint 经独立 verifier 重新播放通过，并非强度结果。该 job 若与演练源码/资产不同，必须重新核对受影响门槛。

原始轨迹、checkpoint 和详日志留在本地忽略目录；结束后以独立规则重放检查全部已完成动作、状态历史、模型加载和终局，单列运行状态与科学验证状态，并保留统一截止与已完成/失败/未完成的分母。浏览器和手机表现不在本协议的 Node Worker pilot 范围内。

## 运行期间核实的保护规则

独立编码审计确认，本冻结 runner 使用裸 `new GameEngine(settings)`，其默认保护规则为 `symmetric-v1`。序列化协议有意省略此默认字段，缺省由当前冻结引擎、Worker 和身份协议解释为 symmetric。普通本地双人三角经 GameController 创建时默认 `duel-first-unprotected-v1`。因此本轮二十局作为明确的对称保护对照，保持原协议、配置和来源原字节。产品默认规则另以显式 protectionRule 的新版本配对验证。该差异由源码证据确定，具体输局的因果解释仍需相应对照。
