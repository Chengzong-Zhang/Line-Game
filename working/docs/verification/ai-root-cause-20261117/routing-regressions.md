# Hard Worker 路由回归（2026-11-17）

当前本地 AI 工厂对三至六人原生棋盘的 Hard 座位选择当前源码 Worker；隐式顺序为 `native-hard-source`，显式顺序为 `native-hard-source-turn-order`。本轮串行运行的五项均退出 0，机器可读结果、命令和源码 SHA 见 [routing-regressions.json](./routing-regressions.json)。

- 路由矩阵覆盖 3–6 人、v2/v3、隐式/显式顺序共 16 组，每组含混合座位、当前 Worker URL 和构造参数；也检查非 Hard 座位、超出活跃人数的 Hard、diamond、非原生棋盘、超出尺寸/人数及不支持规则回落 ordinary。
- 归档测试直接指定 `frozen-workers/web-topology-fix-20261030-r2/MultiplayerHardAIWorker.bundle.mjs`，对 3 人和 4 人分别完成文件资源驱动的真实请求、身份和合法性检查。它只验证历史工件，不表示当前工厂选择此入口。
- v3 当前隐式顺序测试经工厂选择真实源码入口，验证实际请求的规则、玩家、修订、模型身份、终局计分声明、合法动作和原局面不变；显式顺序测试验证实际转移、PROGRESS/RESULT 身份、合法性和原局面不变。原 v3 测试关于输出 bundle 的构建哈希证明属于另一条构建流程，此处不再把该包声称为当前产品入口；本轮不构建或替换 bundle。

修改前旧 frozen 测试及显式顺序测试均因 `native-hard-bundle` 旧路由断言失败；修订后通过。对应原始 stdout/stderr、包括旧失败的原始字节，保存在 `working/tmp/ai-root-cause-20261117/routing-regressions/`。本轮仅为受控 Node 环境与文件资源加载，不等价于浏览器交互、完整对局或棋力验收。
