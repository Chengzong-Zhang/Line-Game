# 固定原始字节的隔离数值参考

新接口 `createPinnedNativePolicyValueReference(bytes, expectedSha256)` 已有 root 实际短回归：`node web/web前端/tests/verify-pinned-native-policy-value-reference-v1.mjs`，Node v22.22.3，退出 0，约 214 ms。这次只运行 g5 全零张量工程 fixture，没有训练、GPU、对局或产品接入。

此前低层 JS 数值接口要求调用者先验证原始候选，再交入 body。如果调用者验证 `candidate_json` 却使用另一个可被替换的 `candidate.body`，校验和实际计算会分离。新增包装在首个 await 前复制精确 Uint8Array，WebCrypto SHA-256 和 fatal UTF-8 解析使用同一副本；解析出的 body 只由评分闭包持有，公开返回冻结的标量 metadata 与 `scores(sample)`。正常评分调用 `nativePolicyValueScores`，不调用 test-only 张量入口。

加载时检查独立外层字节 pin、封套形状、隔离 schema/状态、24 张量的形状和精确 float32、零 value2。回归覆盖原输入和返回数组被改写、异步等待期间改写原 buffer、错误 hash、字节变化、坏 UTF-8、共享内存、错误状态/尺寸/张量及非法观察。原始执行收据及三个源 SHA 在 [compact receipt](native-core-20261118/pinned-reference-fixtures.json)。

该接口只解决“已验字节与所用 body”绑定。expectedSha256 必须由调用者从独立可信收据取得；把候选自报 hash 当 expected 并不能认证来源。它不验证 Python canonical seal、fit、资格数据或产品准入，也不接受训练后的非零 value 候选。metadata 明确 `source_authenticated=false`、`python_canonical_seal_verified=false`、`runtime_admitted=false`。

这里的闭包和字节检查假设受信 JavaScript realm、标准内建函数及原生编码器产生的普通纯数据 sample。它不是对任意同 realm 可执行代码的安全隔离；不可信 callback、getter 或内建原型篡改不在范围内。独立 Terra xhigh 静态审查在此范围未发现字节和 body 错配路径，没有独立重跑。后续 trained loader、来源清单与训练/棋力/手机准入仍需各自实现和验证。
