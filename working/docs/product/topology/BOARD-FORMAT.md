# Board Definition 格式契约

契约版本：board-definition-v1。此格式是新棋盘的普通 JSON 输入；编译后的 Map、Set、TypedArray 等内部结构不得直接进入存档或网络消息。

## 顶层字段

| 字段 | 含义 |
| --- | --- |
| schemaVersion | 固定整数 1 |
| coordinateSystem | 固定 triangular-axial-v1 |
| topology | family、movementStrategy、territoryStrategy、specialVertexPolicy |
| vertices | 唯一 ID 与整数 coordinate 的列表 |
| faces | 有序三角面列表；每项含唯一 id 和三个不同顶点 ID |
| seamPairs | 可选边界单位边配对列表 |
| startingVertices | 可选玩家到原始顶点 ID 的映射 |
| scoring | 样本策略与可选权重 |
| generator | 可选的 generatorVersion、seed、参数；不是恢复的唯一依据 |

face 的第 k 条有向边出现 ID 固定为 faceId:k，端点依次为 vertices[k] 与 vertices[(k+1) mod 3]。相同端点集合不足以区分两个边出现；配对必须引用此出现 ID。

seamPairs 的每项为 id、edgeOccurrenceA、edgeOccurrenceB、endpointMap。endpointMap 仅可为 [0,1] 或 [1,0]。同一出现不可重复、不可自配。未配对且只有一个面关联的出现是真实边界；显示切口不是边界。

## 编译输出

validateBoardDefinition(raw, limits) 返回 ok、value 或稳定 errors。每个 error 为 code、location、detail。compileBoard(definition) 返回不可变 CompiledBoard，至少包含：

- canonicalVertices、原始顶点到规范顶点的映射和规范邻接；
- face/edge occurrence 关联、真实边界样本、方向转移和特殊顶点；
- sampleIds、sampleAdjacency、sampleWeights；
- boundaryComponents、eulerCharacteristic、orientable；
- 图册坐标和可显示的接缝标记；
- 规范化定义、boardHash 与策略版本。

canonicalizeBoard 使用固定 key 排序、UTF-8 JSON 编码和 SHA-256。hash 输入覆盖面/边出现、粘合及方向、起点、样本权重和所有玩法策略；相机、缩放与显示切口不参与。已知 ID 改名可通过给定双射做外部对照，不要求任意同构输入得到同一 hash。

## 资源边界

默认产品上限为 1024 原始顶点、2048 三角面、4096 边出现、512 seamPairs、6 个起点、4096 计分样本和 4096 条单路径状态。JSON 解析前限制 1 MiB；编译与导入失败返回明确错误，不产生部分 CompiledBoard，也不得替换当前对局。后续性能基线可以收紧这些数值，但不得暗中扩大。

## 稳定错误码

至少支持 UNSUPPORTED_SCHEMA、INVALID_COORDINATE、DUPLICATE_VERTEX_ID、DUPLICATE_VERTEX_COORDINATE、UNKNOWN_FACE_VERTEX、DEGENERATE_FACE、NON_UNIT_TRIANGULAR_EDGE、DUPLICATE_FACE_ID、NON_MANIFOLD_EDGE、UNKNOWN_EDGE_OCCURRENCE、SELF_SEAM、DUPLICATE_SEAM_OCCURRENCE、INVALID_ENDPOINT_MAP、DUPLICATE_START_VERTEX、UNKNOWN_START_VERTEX、LIMIT_EXCEEDED 和 DISCONNECTED_BOARD。标准曲面模式另用 NON_MANIFOLD_VERTEX_LINK 报告非流形 link。

## 状态与异步契约

encodeTopologyState 需保存完整规范定义、boardHash、格式/路径/计分策略、规范节点状态、逻辑 pathId 与覆盖、回合、起点、完整 history/Superko、PASS、认输和终局。decodeTopologyState 在隔离环境校验定义/hash/状态一致性。

任何 AI、提示或领土请求及回包必须包含 boardHash、requestId、positionRevision、rulesVersion 与 currentPlayer。相同 revision 但不同 boardHash 仍是过期结果。
