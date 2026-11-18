# 搜索快照缓存恢复修复

实际原生g5反例表明：旧restoreState复用snapshot.cachedTerritories对象；一次分支领土刷新后再恢复，完整规则state相同，缓存area却从1:1变2:1，且hasPendingTerritoryUpdate=false。新回归在旧源码上exit1，命中缓存别名断言；三行局部修复后同一测试exit0。不是单纯看到潜在风险，也不推断它解释了此前某盘败局。

旧AIEngine SHA ab0419d7ca214b29394bcf6a1af613d59381fd42feec8a90051d92da248df2dd；新SHA 2e7ee491a89afca822b9db6c61eb4da839acdbec1c3fdeaaf9ba7c690c4f62df；测试SHA e0326289634aba8f516fc553386014930ac7be255bbbf81f7715d6f0b1d4a7f9。旧源可从本地cef19e00取到。修复复用现有cloneCachedTerritories逻辑，在restore时独立复制外层、玩家对象及polygon/renderPoints坐标数组，不改规则或选择算法。当前缓存其他字段仍浅复制，未来出现其他可变嵌套字段需另扩充。

确切命令`node web/web前端/tests/verify-ai-snapshot-cache-v1.mjs`，旧exit1（140ms），新exit0（238ms）。覆盖三次分支强制领土刷新/复用、几何数组双向隔离、g5真实Minimax/MCTS正常入口及onProgress抛错后的完整状态、缓存、revision与batch flag恢复。异常点有界，不代表全部内部异常和棋型。毫秒数仅是本次工程运行成本，不是公平性能对比。

最终源另依次执行`verify-native-leaf-transition-20261117.mjs`、`verify-minimax-voluntary-pass.mjs`、`verify-classic-minimax-complete-iterations.mjs`（均在web/web前端/tests，node调用），全部exit0，约353/456/1760ms。相关源码和完整stdout收据见同名JSON，独立Terra静态审查未见限定范围内阻断；审查本身没运行测试。

每次恢复新增复制有开销，不能声称性能不变。旧data/fit/eval来源和收据保持原字节；针对旧hash的重验需恢复冻结源/闭包，会拒绝当前漂移源，不通过改hash或重封旧模型绕过。已有模型和最后离线包保持各自原来源，未重训/准入/部署。
