# g11 双人三角 AI 短时成本校准

计时使用的脚本原字节已归档到 `working/tmp/high-level-ai-20261117/calibration-v1/executed-source.mjs`。脚本随后仅用 Prettier 3.6.2 做可读格式整理并通过语法检查，执行版与提交版 SHA 关系见 `calibration-tool-source.json`。下列统计仍绑定计时当时的基线源码，叶修复后成本另见 `LEAF-FIX.md`。

基线 `6739adbc01fda9b4c213051547b86b6545b62bbe`，冻结 `territory-v3`、classic、双人三角 gridSize=11（66 点），种子 11017、11018、11019，各目标前缀 0、8、24、48 次动作。伪随机选择当前真实行动者的合法落点，真实引擎重放，验证每一步行动方与完整序列化状态哈希；PASS 在需要时作为合法动作应用。三次开局状态相同，不是三个独立开局。seed 11017 在第 43 次动作自然结束，48 前缀不存在；其余 11 个均为非终局。

全部计算串行，程序总墙钟 25.5 秒，外层子进程 120 秒硬超时；逐状态、原始 Worker 消息与输入写入被 Git 忽略的 `working/tmp/high-level-ai-20261117/calibration-v1/`。没有训练、产出训练集、修改产品算法或准入。`calibration.json` 为完整聚合。校准不是随机对局总体统计，不能从 11 个局面估计训练产率或首夜成果。

## 教师：每个非终局 1000ms / 100000 节点

教师所需深度为 4；11 次中 10 次时间耗尽、完整深度 0、拒绝标签；唯一完整例是 seed 11019 第 48 步，3 根、42 节点、约 213ms。已到达 ply 4 并不代表全根完整。墙钟包括调用和初始化；根数包含主动 PASS。

| 状态 | 全根数 | 状态 | 调用墙钟 ms | 完成深度 | 已完成根 | 节点 |
|---|---:|---|---:|---:|---:|---:|
| seed-11017-ply-0 | 19 | NO_LABEL_INCOMPLETE_SEARCH | 1006.1 | 0 | 2 | 2875 |
| seed-11017-ply-8 | 29 | NO_LABEL_INCOMPLETE_SEARCH | 1001.0 | 0 | 0 | 1790 |
| seed-11017-ply-24 | 12 | NO_LABEL_INCOMPLETE_SEARCH | 1001.1 | 0 | 1 | 974 |
| seed-11018-ply-0 | 19 | NO_LABEL_INCOMPLETE_SEARCH | 1001.1 | 0 | 2 | 3233 |
| seed-11018-ply-8 | 37 | NO_LABEL_INCOMPLETE_SEARCH | 1001.0 | 0 | 0 | 1929 |
| seed-11018-ply-24 | 28 | NO_LABEL_INCOMPLETE_SEARCH | 1001.6 | 0 | 5 | 972 |
| seed-11018-ply-48 | 6 | NO_LABEL_INCOMPLETE_SEARCH | 1001.5 | 0 | 1 | 432 |
| seed-11019-ply-0 | 19 | NO_LABEL_INCOMPLETE_SEARCH | 1000.7 | 0 | 2 | 2961 |
| seed-11019-ply-8 | 35 | NO_LABEL_INCOMPLETE_SEARCH | 1000.7 | 0 | 0 | 1863 |
| seed-11019-ply-24 | 25 | NO_LABEL_INCOMPLETE_SEARCH | 1001.3 | 0 | 7 | 849 |
| seed-11019-ply-48 | 3 | COMPLETE_LABEL | 212.7 | 4 | 3 | 42 |
| seed-11017-ply-48 | — | not-run-terminal-or-prefix-short | — | — | — | — |

## 原生 Node Worker：两局面、各请求深度 2 和 4

从创建 Worker 到 RESULT 或外部终止计时；单 Worker 外限 11000ms，请求 timeLimitMs=10000。当前 `AIWorker.js` 将内部决策预算钳制至最多 5000ms，故上述请求不是完整 10 秒搜索。所有四次 RESULT 的 request/actor/rules/revision/root 身份匹配、动作合法且原始状态未变；PROGRESS 仅是可执行候选，不是已完成搜索。第 24 手深度 4 明确是 verified-progress-fallback；开局深度 4 仅完成 2 个根，也不是完成深度 4。未发生外部超时。

| 状态 | 请求深度 | 墙钟 ms | 完成深度 | partial | 决策来源 | PROGRESS 条数 |
|---|---:|---:|---:|---|---|---:|
| seed-11017-ply-0-d2 | 2 | 449.4 | 2 | False | search result | 3 |
| seed-11017-ply-0-d4 | 4 | 5094.5 | 0 | True | search result | 3 |
| seed-11017-ply-24-d2 | 2 | 3848.9 | 2 | False | search result | 13 |
| seed-11017-ply-24-d4 | 4 | 5102.6 | 0 | True | verified-progress-fallback | 1 |

该 Node 桌面测量包含 Worker 加载，但不是浏览器、iPhone 18 Pro Max 或其他手机真机数据；不能证明任何平台稳定低于 10 秒，亦不能证明棋力。当前小盘 exact-endgame 仅支持最多 55 点，g11 66 点不适用。本结果只表明首夜 8 小时训练前需要进一步控制真实教师产出/成本和进度恢复，不能凭两档耗时线性推断训练完成规模；后续手机离线候选应复用完整历史、逻辑边、行动者的规则状态及现有平台 Worker/宿主入口，先覆盖双人三角，不需重写 GUI。

## 来源与完整输入摘要

以下是最终 LF 源文件 SHA-256；输入摘要为 `JSON.stringify(serializeEngineState(engine))` 的 SHA-256，原始行动前缀及完整 state 位于本地 ignored 目录。两组哈希分别绑定源码与状态，非模型棋力证明。

- `web/tools/calibrate-high-level-ai-20261117.mjs`: `8d0c64a3705ddf1a253e9ef72013236f7c1a22b4bf84d5d02291528b846371f5`
- `web/web前端/GameEngine.js`: `ef2cba5ab7abad06d895ef0b243249cb1ecfb41c670c27dd0baa914f1707aeb4`
- `web/web前端/AIEngine.js`: `f8ae8a952b8c2a6cb3178cb4bd7e6112cc4786fc1687a7f7ca20c198c4e96615`
- `web/web前端/AIWorker.js`: `cb0589c6f1eeb49814ed00a5cd439c12d00a2282cfb76050f0795f17c3e58d61`
- `web/web前端/AIStateProtocol.js`: `d97e0a65adb28649e0bffd8765d18ea00605a24707f3b1c44cfd24178e3a8efe`
- `web/web前端/DefensiveTrainingTeacher.js`: `83b3194ccfa2452257db26106198a0bcfc2513942e6ee90fe03e6acfabcfabfe`
- `web/web前端/MultiplayerSearch.js`: `d44182690dfeea10a5d16bc6041408b3e356611b15e1b76eb72ab4fb1111efd3`

- `seed-11017-ply-0`: `e1eb98093e5fa7843caafe40ffa6b1f20a0fc01284038245d487c3c1956f1122`
- `seed-11017-ply-8`: `7477f31af7bd33b6e97885510b3312896280cc066ead47fcfe1357a3c5745789`
- `seed-11017-ply-24`: `86823133d848f7b1411dfc3bdf053434ea7635ea31cab8a95d686acb455cab71`
- `seed-11017-ply-48`: `7d71623b67c6186978a712cac88c4c060d33943c6a8a40ed02510808d8381492`
- `seed-11018-ply-0`: `e1eb98093e5fa7843caafe40ffa6b1f20a0fc01284038245d487c3c1956f1122`
- `seed-11018-ply-8`: `8be3a2612867705d8eccd52fb7c0d82d490ce30a778d8ba01a634e9242a25ab0`
- `seed-11018-ply-24`: `22b3e234fbef53a489e23e15528df3085316b9b7040753809df1297c7a651966`
- `seed-11018-ply-48`: `bdf574f3d5fa032e55630462694dc09d9cd208ea661d0a4c5708be812d7b2e09`
- `seed-11019-ply-0`: `e1eb98093e5fa7843caafe40ffa6b1f20a0fc01284038245d487c3c1956f1122`
- `seed-11019-ply-8`: `ebace0c2e7257ef7da567560af7bd7a02e7c9318d452afbcad58529bce987bb6`
- `seed-11019-ply-24`: `8a4c830afbed63fe91293318a8abd68821cd98477b2d2d4033d27e74b4c488ea`
- `seed-11019-ply-48`: `83d6699450f721ec3e38bf4118527e039398a8e3c36292a12a9febdc74190498`

重现使用新的不存在目录与输出路径；脚本拒绝覆盖原结果。原始运行通过外层 120 秒硬超时监督，复现时也应配置相同上限：

```powershell
node web/tools/calibrate-high-level-ai-20261117.mjs --run-root working/tmp/high-level-ai-20261117/calibration-NEW --output working/tmp/high-level-ai-20261117/calibration-NEW.json
```
