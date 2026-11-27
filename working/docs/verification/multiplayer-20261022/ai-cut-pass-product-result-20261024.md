# 2–6 人 AI 防切断、连续切断与主动 PASS 本地结果

日期：2026-10-24  
状态：`LOCAL_PRODUCT_IMPLEMENTED_AND_VERIFIED` / `NOT_PUSHED` / `NOT_DEPLOYED`

## 解决的问题

本轮针对实际对局中观察到的三个共同问题：AI 容易被连续切断、不会主动形成后续仍可继续的切断，以及有合法落点时从不主动 PASS。

- 双人 Minimax 把 PASS 纳入根层和递归搜索。PASS 触发终局时，使用原生离散面积与赢家判断，不用非终局启发值代替。
- 双人 Minimax 新增有界的连续切断防守和主动第二刀支配规则；只有完整比较满足安全条件时才改变原排序。
- 2–6 人 Worker 在“本次 PASS 会立即终局且当前玩家是唯一赢家”时返回 PASS。探测在隔离引擎上进行，不改变正在玩的棋局、Superko 历史或缓存；60ms 是同步软窗口，异常或超限时回退原策略。
- ModelFree 保留 PASS 动作；多人 Hard 可在完整的下一实际对手回复比较中选择非终局战略 PASS。
- 3–6 人 Easy/Medium 在原首选与一个反切修补候选之间做完整回复比较。只有节点损失、覆盖损失均不恶化，至少一项严格改善，且捕获不减少时才替换原首选；不完整、异常或超限均原样回退。
- 页面收到 AI PASS 后检查原生 `skipTurn()` 是否成功。失败时暂停并保留棋局，不静默继续。

## 固定行为证据

- 双人主动连续切断固定前缀 `[[2,0],[3,1],[0,1],[0,4]]`：原首选 `[2,2]`，新首选 `[2,1]`。
- 3 人 Easy：`[6,4] -> [4,2]`；3 人 Medium：`[6,2] -> [4,2]`；4–6 人 Easy/Medium：`[10,8] -> [8,6]`。
- `territory-v2/v3 × 3/4/5/6 人 × Easy/Medium` 共 16 个固定防守组合通过。
- Worker PASS 覆盖双人 Greedy、Minimax、MCTS、legacy PUCT、ModelFree，以及 3–6 人实际多人 Worker；平局、落后、已终局、`topN=0`、Superko 全封锁、探测异常和软窗口超限均保持回退。

上述固定证据证明对应局面中的行为改变。多人连续切断只枚举了下一实际对手的完整 MOVE+PASS 回复和有限后续信号，不代表任意多人轮转下都不可破解，也不是总体胜率证明。

## 本地产品包

- bundle：`feb779315d7be67c9355b3c1c04504267781454e71c4b88f3a390cfb9d34b1fb`
- source map：`b83040964a12ad451d6acfa88c52c09cc15d28951b69426a57fb303d81e0caae`
- build receipt：`b7fc0223c5db47e4166e30c461d4f0729394e5a5416331b774d5c3b5305153df`
- manifest：`d42acdcbd0f460f54353b1cb0e3b8bfbb5e9885d4261ef1093f3315a949a8986`

归档目录：`local_artifacts/multiplayer-20261024/hard-cut-resilience-build-v3`。正式前端 bundle/manifest 与归档字节一致；旧 v1/v2 包未覆盖。

受控验证覆盖 20 个原生 Worker factory 路由、40 个双规则上下文、18 个非空实际请求和 V3 Hard Worker。三份收据分别为：

- application bundle：`29a6088f6aa6bdef4d29314d2bca9b8c48ab9daac3be573fd6ef008d9cd42e89`
- dual rules：`1b3d65839b1fb9b99894b4213aa53502f3555acc976d47569354656ab40c6048`
- V3 Hard Worker：`4da4fe0b7e1e646d4d8f2307cd40868beab38c58c699feac07caccf353cd5043`

当前源码的6个PASS短回归也均以独立进程退出0；命令、源码/检查器哈希和范围见 `ai-pass-short-regression-20261024.json`。
另一次当前15×15双人 Minimax 深度2固定局面检查为3295.724ms，排名和规则/复盘状态保持；这明确不支持“一秒响应”说法。

manifest 的 `verified=false` 与 build receipt 的 `BUILT_NOT_VERIFIED` 保留为构建层状态；上面三份单独收据只证明其各自受控 Node/文件资产合同和 V3 路由。没有浏览器调度、设备时延、总体棋力、推送、部署或公开发布结论。

末次进程核验中本轮相关 Node/Python Worker 为0且没有重复 Worker；历史 PID 41680 已不存在，本轮没有启动或停止它。

永久关闭的 `hard-early-comparison-v1-r1` 没有重跑、续跑、修改预期或换 ID。
