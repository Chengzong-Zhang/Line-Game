# F：基线反例与验证范围

## 基线红测（原始核心源码）

基线为 `2c23aeab60c38628fc077186b1fd50dd38f014c2`，分支 `codex/ai-reliability-20261117`。执行时 `OnlineApp.js`、`RootStability.js`、`GameEngine.js` 与该基线一致。两个新测试均在实现前按冻结协议执行并按预期失败；完整命令、单项退出码、耗时、源码 SHA-256 与原始输出路径见 [F-baseline.json](F-baseline.json)。

`verify-ai-result-contract-20261117.mjs` 用 `OnlineApp.setup`、真实 `handleControllerReady`/控制器状态回调、真实 AI Worker 回调和带有效请求身份的 `RESULT`。注入前确认有合法落点。空 `moves` 令规则状态从 WHITE 行动方推进到 BLACK，并将连续 PASS 计数加一；完整差异在原始日志内。当前失败发生在缺失 `moves` 案例的状态不变断言，后续空数组、`null`、非法动作与显式 PASS 的断言尚未由基线单次运行到达。

`verify-root-stability-mode-20261117.mjs` 执行冻结的十动作反例：

1. B `[0,3]`
2. W `[0,4]`
3. B `[1,2]`
4. W `[3,0]`
5. B `[2,2]`
6. W `PASS`
7. B `[2,0]`
8. W `[2,1]`
9. B `root_relocate [0,3]`
10. W `[0,1]`

每个普通动作和起点动作均由原生 `GameEngine` 接受。分析前状态哈希快照相同，检查分析无副作用。基线在第九动作前已错误发放 `complete:true` 证书，详细证书对象会直接打印到原始日志；期望是 `complete:false` 且 `nodeKeys:[]`。旧根仍作为普通 BLACK 节点保留在根迁移之后，最后一手才将其捕获；根模式证书在迁移前后均须为空。

## 文件与限制

- 两个测试针对本协议两项契约；共同切点使用符号路径，其结论仅为结构测试。
- 通过固定根、加根与拓扑模式的原生引擎对象检查证书不变，不能代替既有完整拓扑稳定性测试。
- RESULT harness 通过 Vue/DOM/Worker/timer stub 建立真实应用入口调用链；不是浏览器或设备验收。
- 基线首个断言失败会中止该测试进程，因此基线日志没有逐项运行空数组、`null`、非法动作、显式 PASS，也没有跑完整稳定性模式断言。最终实现后这些分支由完整新测试和回归覆盖，不能倒推为逐项基线结果。
- 胜率对局 0、训练种子 0、新训练 0；此验证不支持棋力提升或产品准入结论。

## 实现后串行回归

最终收据为 [F-results-final.json](F-results-final.json)，执行命令为 `python working/tools/verify-ai-reliability-20261117.py --phase final --output working/docs/verification/ai-reliability-20261117/F-results-final.json`，单项外限 120 秒、总外限 600 秒。13 项全通过，runner 总耗时 22.938 秒、退出码 0；每项退出码、耗时、SHA-256 和原始日志路径均在收据中。

覆盖项包括：

- 两个新契约测试：实际 `OnlineApp.setup` 与 Worker RESULT 回调的 missing/empty/null/illegal/explicit PASS；完整原生移根十动作反例；classic、fixed-double、add 和拓扑证书；符号共同切点。
- 兼容性入口测试：受控通用空动作接口在明确无非 PASS 动作时执行真实 PASS；root-only 通过局部 `_hasValidMoves` stub 制造“普通落点无效”，但根动作枚举和 `_hasAnyNonPassAction` 保持原生，以验证合法根动作阻止 PASS；多人和拓扑请求断言实际 `strategy` 与路线身份并保留错误路径；过期请求不执行；relocate tactical overlay 返回不适用且不改变状态。
- 现有回归：`verify-root-stability.mjs`、`verify-root-actions.mjs`、主动 PASS、终局获胜 PASS、AI 控制流、根动作 AI、Worker 会话恢复、多人连续防守、多人困难回复韧性、defensive training v1。

第一次最终 runner 启动因 Windows 默认文本编码无法解码 Node 输出而中止，未生成完整收据；runner 改用 UTF-8 替换解码后重新全量执行，以上收据是完整重跑结果。先前的 `F-results.json` 与 `F-results-rerun.json` 是成功但较早的中间收据，最终结论以 `F-results-final.json` 为准。

## 未覆盖范围

- Vue/DOM/Worker/timer stub 不是浏览器真实点击、微信运行环境或真机验收。
- 强制无动作与 root-only 输入使用测试内标注的窄接口 stub；合法 PASS 转移、根动作枚举、请求身份、规则状态与应用回调为原生路径。
- 多人防守回归是既有固定反例，不代表所有对局策略优势；没有真实对局棋力 oracle、胜率实验、训练或产品准入测量。
- 复杂性能结论不包括目标手机主线程长任务与上屏指标。
