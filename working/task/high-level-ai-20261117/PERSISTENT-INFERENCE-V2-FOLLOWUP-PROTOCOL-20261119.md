# 新候选泛化与 V2 推理：一小时后续方案

状态：代码、输入模板和检查入口已经准备，**尚未获得新的计算时长，也没有创建新的有效 window 或运行任务**。原十小时窗口于 2026-11-19 04:40:00.277 结束，原记录不改。本方案不增加训练更新、不自动替换产品或旧试玩、不发布。

## 问题、固定对象与预期信息

1. V2 在保留 V1 算术和搜索规则的条件下，能否减少重复模型校验和逐手 Worker 冷启动？先证明所选输入的数值/固定模拟输出一致，再报告首手和暖手耗时；三状态样例不构成全局等价、硬实时或普遍提速保证。
2. b76 在 canonical 开发八局全胜后，能否在两个新四手前缀对父 d0 与 M3 仍胜出？八局只用于有明确范围的泛化筛查，不是最高棋力、稳定真人优势或手机准入。

候选固定 `b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637`，父 d0 固定 `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15`；均从已完成收据取身份。没有新拟合，也不按中途胜负换模型。

## 一个共同窗口

用户明确同意后，由总控记录答复并在实际开始时创建新的 `lifeline-authorized-compute-window-v1`：start 为那时的真实时间、deadline=start+3600000、max_wall_ms=3600000。scope 同时包含 `native-pv-v2-live-parity` 和 `native-pv-followup-screen`。window 原始 SHA 绑定后续 plan/job。

**时间、SHA 和非空 authorization 文本只验证配置身份，不独立认证聊天授权。** 在收到明确答复前，总控不创建有效窗口、不启动真实检查；本协议或模板都不是授权。

两阶段、来源读取、恢复、评估、收尾共用这一小时：先给短工程检查最多十分钟，其余至多约五十分钟用于八局筛查与验收。任何阶段未完成都保留实际进度；不能因剩余时长少或某局落后延长 deadline。若工程检查结束时不足十五分钟，不启动新赛程。

## 第一阶段：真实数值与固定模拟对照

入口：`web/tools/verify-native-pv-v2-live-parity.mjs`。模板：`PERSISTENT-INFERENCE-V2-LIVE-PLAN-TEMPLATE-20261119.json`，其中 `windowSha256:null` 明确表示未绑定、不可执行；收到授权后复制到新的本地运行根并填入真实 window SHA，不改模板或旧运行树。

固定输入为已准备文件 `R/defense-quality-pilot-1/g001/fit/prepared/00000000.json` 的 units 0、16、32，文件 SHA `940898d9c87d0fc0e45483990c60b819b8336f8806c6ed75e981528c000eb0b0`。这些是既有训练链状态，只用于工程验证，绝不称独立强度样本。

- 同一 observation、同一候选字节，V1/V2 logits、合法概率、value 要逐项精确一致；遇到数值不一致停止 V2 后续搜索，保留失败。
- 每个状态分别重建引擎，V1 单步 Worker 与 V2 常驻 Worker 比较 16 次模拟、256 节点上限、深度上限 8、cPuct=1.4、priorMix=0.05、root proof 预算 0。内部最多7.5秒、完整工程回合外限十秒，首手初始化计入；跨三状态只复用 V2 模型，不复用引擎/树。
- 两侧确实都完成16次模拟后才比较每根 prior/visits/valueSum、选点与动作；否则记 `INCOMPLETE_FIXED_SIM_SCOPE`。不能把时间预算引起的不同完成数说成数值不等价，也不能将达到模拟上限当作棋力证明。
- 输出记录首手、暖手、总时长、实际模拟数、失败及身份，不做三点样本的普遍速度推断。结束/失败关闭 V2 session；真实长期恢复、手机和浏览器对战仍是另外的验收。

命令模板，所有 ABS/HASH 均在批准后从真实文件取得：

```text
node web/tools/verify-native-pv-v2-live-parity.mjs --plan ABS_PLAN --plan-sha PLAN_SHA --window ABS_WINDOW --window-sha WINDOW_SHA --output ABS_NEW_REPORT
```

工程检查宜作为独立短 job 由现有 supervisor/guardian 管理，使用新窗口截止及最多十分钟阶段上限；不修改监督框架。V2 数值或会话错误仅停止新 V2 路径；若 b76/规则身份本身没有问题，第二阶段仍可使用已验证的 V1 路径。

## 第二阶段：固定 b76 的新前缀八局筛查

入口：`working/tools/prepare-native-pv-followup-screen-20261119.mjs`。它沿用此前尚未运行的 seed=20261123 前缀生成法，保留原准备器与原截止证据。新 window 仅覆盖新的独立运行根，不修改旧 job 或伪装同次 resume。

```text
node working/tools/prepare-native-pv-followup-screen-20261119.mjs --prepare --window ABS_WINDOW --window-sha WINDOW_SHA --out-root ABS_NEW_SCREEN_ROOT
```

准备器只打印现有 supervisor 的启动命令，不自行启动；总控核验生成的 window/config/job/plan 后再执行。输出必须物理位于 `working/tmp/high-level-ai-20261117/` 且在原 R 之外，不经过重定向链接覆盖旧证据。

- 两个不同的四次实际动作前缀，合法集合包含 PASS，拒提前自然终局，每个最多128次确定性尝试；不根据任何模型输赢筛开局。
- 排除三个可追溯 native 训练祖先轨迹中的初始/全部后继完整状态哈希，并排除两前缀重复。只对最终四手状态保证此排重范围；更早 numerical/B 祖先、短前缀与结构相似性仍有未知，不称完全未见、代表性随机样本或盲测。
- 每前缀对 d0 与 M3 各换座，共8局。**使用已有 v6 arena 和 V1 transport**，不会把未经真实验证的 V2 用来改变棋力比较条件。
- Native 双方内部最多7.5秒、1024模拟/2048节点/深度上限16，全部行动外限10秒。M3配置请求7500ms，现有 Worker 实际最多5000ms；记录实际完成深度/partial，不称等内部算力。
- 八局全部预定、逐行动/逐局增量持久化，采用已验证的同一 arena/supervisor/guardian 代码与损坏停止规则，单 worker、重复启动拒绝、最多两次有界恢复。新配置来源先核后启动，不重新运行完成对局。
- 暂停/停止通过新运行根的 PAUSE/STOP；原旧登录任务和 guard 不适用于新窗口，不能复用其硬编码旧截止。需要登录恢复时只为新 job 绑定新窗口，不启动旧任务。

T+59分45秒写新运行根 STOP，排空或由原截止清理。若已有中断或截止，保存完成局与在途完整状态、退出码和实际单位；后续追加预算必须另行明确并按可追溯继续方式处理，不能清证据重新下。

## 结果口径和后续决定

只对自然终局统计胜平负，分对手、座位、前缀列出，超时、错误、非法和未完成单列。父 d0 不能误标为最早旧 C44ae；新八局与旧 d0 的32局、canonical开发八局分开。

首要输出是模型在这两组新前缀是否仍表现良好、是否出现可复现的新败局；小样本不设“最高/稳定/产品通过”的自动门。不能对未完成批次只挑获胜局，不能看结果后换前缀或阈值。V2 通过真实有限工程检查也不自动进入产品或新训练；数值/固定模拟、同时间搜索量、完整对局、真人和手机各自验收。

本次另外已经构建 b76 的独立离线包 `native-pv-play-lab-v2/c1d8c62617034bb29aef48263cdb41f9111b992b9015d37b144b79f04d6744b2`，139项资源哈希核验通过，状态 `BUILT_NOT_BROWSER_VERIFIED`，内部仍用原浏览器计算路径。构建没有执行模型前向或对局，也没有替换旧包/旧会话；不能继承 d0 包的浏览器通过状态。
