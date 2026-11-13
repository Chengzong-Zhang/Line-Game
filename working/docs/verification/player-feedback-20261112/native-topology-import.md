# 微信原生拓扑棋谱的 Web 导入兼容

## 实际样本与故障

本次使用服务器匿名贡献库只读取得的 `server-protocol-4`。原始文件留在被忽略的 `working/tmp/player-feedback-20261112/server/`，提交证据包含散列、协议与校验结果。

该记录为 4 人、8 盘、`simple-rays-v3` 克莱因瓶，9 个动作，终局已有 8 条逻辑路径与 6 个历史键。完整源记录的规范序列化 SHA-256 为 `f019b0d38192ed18e7230b038eaf77d98b27b2d3335c34f2dc86bcb310bde87b`。

| 协议字段 | 匿名原记录 |
| --- | --- |
| format | `lifeline-topology-replay` |
| schemaVersion | `1` |
| engineFamily | `lifeline-topology-engine` |
| rulesVersion | `surface-v1` |
| topologyProtocolVersion | `board-topology-v1` |
| boardHash | `3439ecb6a21c2bc7f3d6ff6e9690255610afa1587c923e45e5dbdf8ae1b8ca88` |
| finalState.stateHash | `sha256:01d1ac3ede5fc45f96d02066959b668b24f3499d1d2868f5343a1eb0b00cd6bd` |

根因是两个拓扑 family 使用同一个 format 和 schemaVersion。微信原生 schema 1 保存动作与完整 `finalState` 承诺，Web family 保存 `initialState` 与逐事件哈希链。`ba666b1b` 和本轮修复前的 Web 入口均在 family/字段检查处拒绝原样记录。当前微信原生严格验证器通过该记录，完整终态散列与源记录相同。

## 精确适配

`ReplayCodec.validateTopologyReplayDocument` 对微信原生 family 增加显式分派。适配器执行以下核验。

- 校验既定 family、schema、规则和拓扑协议，核对玩家、永久根配置及显式行动顺序。
- 严格解码完整终态，重编译定义并核对 config、finalState、状态证书的 boardHash。
- 用相同 canonical JSON / SHA-256 规则核对源完整终态 checksum。
- 从配置初态按全部动作重新执行，校验规范顶点、行动方、PASS、认输、连线、切断、Superko 与终局。
- 新建独立 Web 导航文档，其完整终态 SHA-256 必须与源终态一致，因此路径、全部根、历史、行动顺序、PASS 记录、行动方、revision、计分终局都被完整承诺约束。
- 返回保留原 family 的 `sourceDocument`，以及供现有 Web 界面使用的独立 `document`。原始文件内容保留。

原生 schema 1 的每步展示效果由完整规则重放产生。合成最小反例核对首步两条不同逻辑路径与 +7 离散面积。适配生成的 Web 文档再次通过已有 Web family 校验器。

本次跨平台验收方向为微信原生导出 → Web 导入。正常 Web family 与原生 family 均通过 Web 导入入口分派；微信原生记录仍通过其原生严格验证器。

## 回归与原样结果

```powershell
node --unhandled-rejections=strict web/web前端/tests/verify-topology-native-replay-import-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-replay-codec.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-replay-processing-feedback.mjs
node --unhandled-rejections=strict web/web前端/tests/verify-topology-round5-replay-ui.mjs
```

上述检查全部通过。新增回归由本地生成的同 schema 最小合法棋谱组成，覆盖协议/棋盘/根规则/行动方篡改、重新计算 checksum 后的历史/路径/turnCount 篡改、稀疏动作、取消、旧协议字段默认值、多永久根、WHITE 先行动顺序与 serialized compiled-definition 重编译。

原样匿名 9 步记录经过生产 `App.handleImportReplay`、打开复盘、0/1/4/9 步跳转、事件效果读取及退出复盘，最终终态 SHA-256 与源记录相同，原本地对局完整恢复。该流程使用真实 App/controller/rules，Vue 生命周期与绘制使用替身。浏览器真实文件选择验收由主控继续记录。

紧凑结果见 `native-topology-import.json`。浏览器验收输入位于本地 `working/tmp/player-feedback-20261112/server/server-protocol-4.json`。
