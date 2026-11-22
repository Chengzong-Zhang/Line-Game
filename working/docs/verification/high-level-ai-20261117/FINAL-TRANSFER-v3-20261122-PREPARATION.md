# V4续跑的终评接线验证

状态为配置/文件级验证通过，真实终评尚未准备或启动。仍是R2冻结四前缀、四对手、双座32局，分批16+16，共同截止北京时间2026-11-23 00:30。R4显式桥接旧配置与V4 recovery receipt，核cycle/config身份和99项源码闭包，强制选最新完整fit，损坏g2收据不得回退g1；开局与所有最终replay再去重。

独立Terra审查实际发现并修正了误用v2执行目录、允许选旧代的缺口；两轮加载校验后的实时截止检查已补齐。准备使用文件同步与hardlink独占发布，重复文件必须原字节一致，目录不得重定向。原审查记录保留在FINAL-TRANSFER-V3-INDEPENDENT-REVIEW-20261122。

root及独立Terra实际执行 `node working/tools/verify-FINAL-TRANSFER-v3-20261122.mjs` 退出0：G5接受两批各16、拒绝四前缀单批，顺序/源/候选/收据/截止/静止cycle门禁，以及孤立temp、同值并发、重复写、不同值拒绝并保留原字节。actual_workers=0，model_scores=0。本次没有物理断电或完整准备器被杀后的端到端实测。源码/协议SHA见同名JSON。
