# FINAL-TRANSFER R2 静态独立审查（2026-11-22）

**结论：R2 不能启动终评。**准备器生成4个 openings 的 `lifeline-baseline-arena-v8-native-evaluation`；V8 对 evaluation 的 `v7` 为 false，配置检查的开局上限为 `(v7 ? 16 : 2)`，因此4 > 2，必定抛出 `Invalid arena configuration`，先于对局。赛程本身按四开局、四对手、每对手换座编出32个唯一 ID，每个对手8局；这不能绕过开局数量检查。已通知任务负责人使用独立新版本分为两批各16局；不改在跑训练所用V8及冻结R2。

**准备到启动之间存在漂移窗口。**R2准备器检查 cycle 在准备期间未变，并将 cycle、候选、轨迹、协议及源码路径纳入 `identity_files` 和计划的 source hashes。supervisor 在启动时基于当时文件重算自己的身份，但不把这些值与准备时的 `plan.cycle_sha256` / `plan.source_hashes` 比较；例如准备后循环恢复并更改 cycle、然后才启动终评，supervisor可把已变化的文件作为新身份，不会仅凭 identity_files 拒绝。必须由新的受监督入口绑定冻结 plan 字节，在启动前核对 cycle、所有固定源/证据哈希，并保证 cycle 静止；这不是声称当前已发生变更。

**候选和数据链。**`inspectNativePolicyValueParentEvidence` 校验候选原字节、fit config、receipt及 manifest SHA 与 11 路双人 triangle/territory-v3 域。其返回 files 的顺序为 fit config、receipt、manifest，因此按 `manifest.json` 选择实际训练 manifest 的现有代码与当前接口一致。准备器遍历 cycle.batches 与实际 fit manifest、校验每条被引用轨迹哈希并读取全动作前后状态链，针对冻结首手及末状态检查重复；未来生成的批次尚不存在，不能预称通过。初始旧 replay 的 manifest SHA 已固定；新批次是否重叠在终评准备时才可决定。

**对照与期限。**固定赛程包含 44ae、请求 M3、请求 M4、GAIL 各8局、每个开局各黑白一次。44ae 历史 manifest 元数据为11路双人三角 territory-v3；GAIL manifest 的浏览器适用范围为双人、尺寸5–15，11在范围内，其资源大小 3027432 字节、SHA-256 `5951e4e3f057893275df6f44543f3747cd4275a616d52a5b8355e51760faea71` 与 manifest 一致；这不证明其训练规则域与本批完全一致。M3/M4请求7500ms，AIWorker 内部上限5000ms，不能把请求深度当实际完成深度。V8 与 supervisor v2均被列入来源与 job 身份，绝对截止固定 `1795365000000`；必须结合上面的漂移问题验收启动绑定。

**停止和状态边界。**当前只读快照 cycle 为 RUNNING、0代完成、data active，因此现有门会拒绝终评准备。代码要求至少1代完成、状态 COMPLETE/PAUSED/STOPPED 且 active_job为空；有active job的暂停保留字段会被拒绝，不应手改状态。状态文件本身不能替代进程/监督器静止核验。

**冻结材料。**R2 openings SHA-256 `06169fa9df941ad83eacd9083e0272de44fb1297b3ee05903302d10f60b17493`，与协议一致；当前 R2 preparer SHA-256 `a72a8f3846c010ae16f5e83d98ec4f220d23f597f99f0db30d7ce7e765061a3b`，与 frozen.preparer_sha256 精确一致。赛程检查为纯元数据；本审查未启动模型、搜索、终评或训练，也未重新执行轨迹规则重放。后续R3须另行审查，不能把本报告当R3验收。

## R3 / 两批 v2 交叉审查

原R2两项问题的直接修正已核对：R3按原冻结四个prefix生成两批，每批2开局、16唯一赛程；各对手两批合计8局并换座。两个job显式携带相同 plan SHA，checked runner 在动态导入V8前后校验plan、来源、候选、cycle及窗口，批B读取批A监督器最终attempt的干净退出、16局progress/checkpoint/summary一致后才进入。V8导出的 `main` 可由wrapper同进程调用；正在运行的V8源码未改。新监督与两批均使用同一绝对截止。

独立执行 `node working/tools/verify-FINAL-TRANSFER-v2-20261122.mjs` 得 PASS_FINAL_TRANSFER_V2_G5_AND_GATE：G5 mock配置验证两批各16局、4开局拒绝；合成plan/source/cycle/deadline和前批门校验；0真实worker、0模型评分。门禁对批A checkpoint/summary仅逐局比较 ID 与状态，并不比较比分或重放全部轨迹；终评结果统计仍须独立核验。真实候选、未来最终replay是否与冻结开局重合，必须等至少一代结束且循环静止后由准备器检查，不能由本次合成测试预先断言。

审查时 R3 preparer SHA-256 `10164840fbe99d3aa46365af90cb049a9199fce2f7bf88394cb1cbbb9c491d6a`，checked runner `24c68ddcce84ef154fe6565ac77b5c472be3b595cd531905feb79e8792e253f6`，synthetic verifier `df63166aafef693c1c1541645d3b2d0195438f5dcf0e4de231bf3ceea105ad9a`，v2 protocol `6364478ff9feebb753368a78b46613237c5c37620b15745fcebe97643bb4f873`（作者按本审查补充门禁范围后的最终版）；R2 frozen openings SHA不变。以上是源码及合成证据检查，不是终评准备/启动/对局完成证明。
