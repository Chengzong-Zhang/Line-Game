# Persistent inference V2 独立静态审查（2026-11-19）

## 范围与结论

旧计算预算已截止；本审查仅读取源码与 diff，未执行模型前向、引擎、搜索、训练、对局或 Torch。当前 V2 inference 与 V1 的数值运算文本一致，唯一实质变化是将权重校验移至工厂初始化；这不是运行时数值一致性证明。会话和 worker 正在编写，下面的契约须结合最终源码复核。

## 高价值审查点

1. **私有权重与数值顺序。** `web/tools/native-policy-value-trained-inference-v2.mjs:17`、`:109`：`forward` 未导出，JSON 解析得到的 body 仅由闭包持有，返回对象只暴露 metadata 和 scores；在代码所述 trusted realm 假设下，没有公开的免检权重入口。与 V1 的固定 diff 显示算术循环次序相同，V2 去除每次 scores 的 `validateWeights`，并新增 metadata `reference_version`。保持此封装；如果未来泄露 body 或可变权重引用，则校验一次不再安全。严格 metadata 整体比较的调用者须检查新增字段兼容。
2. **请求身份和状态不可复用。** `web/tools/native-pv-arena-worker-v1.mjs:19`、`:25`、`:33` 和 `native-policy-value-search-v1.mjs:26`：V1 每请求重建引擎和搜索，核对序列化状态、行动方并验证搜索后未变。V2 可复用参考模型和仅闭包持有 reference/modelHash 的 evaluator 函数，但每次必须从完整状态新建 engine/搜索树，逐请求绑定 requestId、actor、完整 state hash（包括 historyHashes、规则、行动次序等）、模型身份及预算；同一棋面、不同 Superko 历史不能复用结果。迟到答复也不能满足后续请求。
3. **首请求时限与故障处理。** `web/tools/native-pv-arena-adapter-v1.mjs:123`、`:129`、`:142`、`:150`，`native-pv-arena-worker-v1.mjs:23`：预算起点包含准备、启动、加载和通信；worker 搜索预算为剩余时间与配置上限的较小值。模型加载占满预算时必须超时；结果到达即使抢在定时器之前，也须检查实际时间。超时、错误、关闭时应终止或隔离原 worker、清理监听器并保证待决 Promise 结束，不得把迟到结果当新请求响应。V1 搜索是合作式时限，单次同步操作可超时，因此不能宣称硬实时；adapter 的检查和终止也有额外耗时。
4. **现有数据与性能结论的边界。** `web/tools/native-policy-value-search-evaluator-v1.mjs:12`：V1 evaluator 接收固定 schema、身份与范围 metadata，score 需同步；V2 保持该契约。mock 只检验消息与生命周期，不能证明真实权重的 logits、probabilities、value 一致，也不能证明相同端到端预算内模拟次数增加、棋力提高、手机达标或长任务中断恢复。需要后续获得新计算授权后，在相同候选 hash、完整输入、规则、搜索配置、随机条件和计时范围下开展真实 parity 与冷/热同预算比较；棋力、设备及恢复分别验证。

## 最终代码审查

下方记录先发现的问题与最终固定源码复核；先前问题已修复。


### 初次静态检查（保留发现过程）

- `web/tools/native-pv-arena-worker-v2.mjs:14`–`:28` 一次读取并校验模型；`:30`–`:48` 每次消息重建 engine、调用局部搜索，复用的 evaluator 闭包只含参考模型与 hash。`:36`–`:37` 验证完整序列化状态和 actor，`:50`–`:53` 检查搜索后状态及截止时间。未发现跨请求引擎或搜索树复用。完整状态语义仍依赖既有 serializer 与重建器的契约。
- `web/tools/native-pv-arena-session-v2.mjs:45`、`:52`、`:97`：会话身份、请求 ID、状态 hash、actor、模型和搜索规格均有检查；启动为惰性，deadline 是调用者提供的绝对值。超时/取消会关闭整个会话并终止 worker，后续必须新建会话。`sessionRequestMs` 的计时起点在本地 hash/clone 后，不能用作完整决策耗时。
- **截止竞争可能误报状态：** `web/tools/native-pv-arena-worker-v2.mjs:33`、`:39`、`:53` 发现超时直接抛错；`web/tools/native-pv-arena-session-v2.mjs:94` 将 worker 错误统一编码为 WORKER，`web/tools/native-pv-arena-adapter-v2.mjs:96` 因此可能把到期请求报告为 `error`，具体取决于 worker error 与父线程 timer 的先后。应显式传递并验证 timeout 错误，或在父线程结合截止时间分类，且覆盖竞态。
- **并发调用语义须明确：** `web/tools/native-pv-arena-session-v2.mjs:100`–`:112` 第二个请求遇到 BUSY 时会 shutdown，也会拒绝原先正在执行的请求。如果期望 singleflight 只拒绝第二个调用，应将 BUSY 排除出 shutdown；若有意全部失败，则须在接口契约和测试中明确。
- `web/tools/native-pv-arena-adapter-v2.mjs:41`–`:50` 使用外部 started 或入口默认值计算绝对 deadline，准备时间计入预算；`:83` 复用 V1 replay evidence 验证，`:85` 在验证后再次检查时限。worker/result 验证后仍可能因终止或同步操作耗时超过时限，不能称硬实时。


### 最终固定源码复核

- session SHA-256 `8c7fc95f19c940033b4e3fbe4938cf5f333190411631bfa3f0a55a595a9326ff`：`:95`–`:98` 在 worker error/exit 到达时按绝对 deadline 分类；`:116` 将 BUSY 排除在 shutdown 之外。mock 源码 `verify-native-pv-arena-session-v2.mjs:85`–`:103` 分别覆盖首请求继续和截止竞争。本审查只读测试源码，未自行运行。
- worker SHA-256 `a022f00b8bad06bc62b732ef6f847078ab06fe49667ed0876aaa8a33d1b39843`：模型只初始化一次；每个请求的新 engine 和局部搜索不继承旧树。完整序列化状态和 actor 往返核对。
- inference SHA-256 `b5d495908ea334c10771f9be08d47d551120ed166762aa6922bf102d2bb69378`：权重通过解析后的闭包私有持有，未导出免检 forward；固定 diff 中浮点运算顺序未变。`reference_version` 是新增 metadata，现有 evaluator 检查所需字段而非整体严格相等。
- adapter 当前实现启动计时包含首请求冷加载，返回前分别检查 worker 和两轮证据校验后的 deadline；V2 transport 有独立验证入口并复用 V1 动作验证。旧 V1 inference、worker、adapter 的工作树 diff 为空，未见旧 arena 入口改动。结束路径仍有同步状态检查或等待 worker 终止，不能推断硬实时上限。

最终静态复核未发现新增阻断问题。以上不等于运行测试通过；mock fixture、真实模型数值 parity、同预算模拟量、棋力、手机表现和长期恢复分别是不同证据，后五项尚未在本次审查执行或证明。

## 新窗口准备器与候选包的只读复核

`working/tools/prepare-native-pv-followup-screen-20261119.mjs` 的窗口校验要求独立的、已开始且剩余至少 15 分钟的最多一小时窗口，并拒绝明确列出的旧起点。窗口 JSON 的 SHA 只固定文件身份，不认证用户聊天授权；必须由总控收到用户明确授权后创建并固定窗口，当前审查没有授权运行该计算。无需另建认证平台。

准备器固定 b76 候选和 d0 父候选文件 hash、校验三代 native fit 收据和清单，以轨迹初始及后续状态 hash 排除新四手最终状态，并避免两个新开局重复。范围仅为可追溯的三代和四手最终状态；历史轨迹后继 hash 链本次未用引擎重放，也不证明所有短前缀、未追溯祖先都未见。输出父目录先做 realpath，要求在 scratch 内且不在旧冻结根内，拒绝已有输出；会场配置为 v6，使用 v1 adapter，未将未验证的持久 V2 推理用于棋力评估。

只读逐资源计算大小和 SHA：b76 的 c1d8… 包 139/139 与 manifest 一致，目录、manifest、receipt 版本一致，候选 SHA 为 `b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637`。旧 d0 的 580a… 包 139/139 一致，候选仍为 `d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15`；旧 44ae 的 `native-pv-play-lab/fa269a93f29af2c81d80982fa1d9d2cdec69f5f6e51ad23a6db8207366e9ad06` 包 137/137 一致，候选仍为 `44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9`。各包路径独立；当前内部哈希一致不能单独证明与构建前的全部字节相同。新包仍为 BUILT_NOT_BROWSER_VERIFIED，未运行浏览器、worker、模型或引擎。
