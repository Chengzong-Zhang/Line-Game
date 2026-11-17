# 教师 value-search 几何缓存接入验证

协调者在最终工作字节上实际执行八项有界检查，全部退出 0，详细命令参数、来源哈希和时长见同名 JSON。

- `node web/web前端/tests/verify-defensive-teacher-geometry-20261118.mjs --full-g11`：23.7905146 秒，120 秒外限未触发；完整 g11 基线/候选 11702 节点、35 全根、实际深度4，稳定搜索收据与完整 label 严格相等，源状态不变。
- 现有 teacher、reply coverage、根/完整状态、consumer integrity、consumer canonical split、campaign恢复和标准 corpus 提取回归均通过。consumer integrity 使用新唯一目录及 `expect-reject`，canonical split 消费该新 fixture。campaign 51.773 秒，保留已完成单位、正确部分结局、损坏拒绝与进程退出检查通过。

Teacher 仅显式开启私有原生固定几何的双人三角g11/v3/classic/root-v1单根 clone 缓存；其他域回退原生。独立 coverage 的默认调用不启用缓存。支持该域的 symmetric 与 duel 保护规则，实际棋步合法性仍由原生引擎决定。缓存不保存棋子占用、逻辑边存活状态、历史或连通结果。正常 restore 替换这些状态时依然重新读取；每次调用检查两席元数据/根和 positionKeys 引用/大小，契约变化显性报错。私有 clone 的 positionKeys 内容固定是前提，守卫不能检测同大小原地替换，不能将该 helper 推广为任意外部引擎的安全缓存。

首次回归编排误将 consumer integrity 以无参数默认路径运行，旧 fixed fixture 的来源身份被正确拒绝。保留失败收据；只重跑该测试及后续依赖，使用新目录与正确参数。未改旧 fixture、未放松来源检查。其余已通过项目未因这次调用修正重复计算。

本报告支持受限语义接入与现有生成/消费/恢复回归；没有证明所有局面等价或总体数据产率提高。完整g11诊断之前的signed-zero档案比较见独立报告。旧来源标签保持原版本，新运行必须冻结新来源身份。未训练模型、未改变普通产品路由或准入、未发布。
