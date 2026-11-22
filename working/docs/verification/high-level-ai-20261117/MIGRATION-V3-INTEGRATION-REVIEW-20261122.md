# V3 首次迁移启动：调用链静态审查（2026-11-22）

结论：在本次检查的源码和现存文件下，未发现必然导致首次启动立即失败的反例；这不是执行验收。未获得新窗口，未创建新根、加载候选进行推理、重放真实对局或启动真实任务。真实动作证据合法性、下次启动环境、时间窗口及运行时恢复仍未验证。

1. 准备入口只复制旧 config 和 checkpoint。V8 仅在 checkpoint 缺失时检查 progress/summary；有 checkpoint 时直接验封印、计算身份并读取局面，因此没有旧 progress 本身不阻止恢复。新 data supervisor 从自身全新 job/state 开始，其独立 job identity 不等于旧 job identity；它首次读取 V8 产生的 progress 后绑定 worker_identity。若旧 V8 配置、源码、模型字节或 Node 运行身份漂移，V8 会拒绝旧 checkpoint。当前只读复算的旧 V8 identity 为 `dbe4e269eb27afc62d54754796213673961f8086bc4e0f9eabc9a8dd5cf43e31`，与封存值相同；旧 supervisor job identity 为 `1952a72ed1493cf6fc418c1caf4fc7fe9ca1315c47828d0a802f594db99806a9`。这不证明下次启动时仍一致。
2. 第6局保存三步，V8 按顺序重建全部已有动作，未终局时保留重建后的 live；后续从其当前局面继续。V8 用 opening 步数 + 后缀序号、seed、game ID 和 before hash 验证抽样。对 64 个现存 native 动作只按保存的搜索证据运行抽样纯函数：62 个 eligible 全部与保存的抽样和动作一致，另2个 ineligible；第6局3步均一致。此检查未执行游戏重放或模型。
3. 将旧 loop config 的第1代模板复制后，按 v3 loop 的赋值覆盖前两座 candidatePath/candidateSha256，并按原 seed 计算第1代种子；序列化结果与旧 data/config.json 原字节相同，SHA-256 `5dff6f5ada63b26a5e3fe274b701d27433bf7f6071ea0664cf8f81fea54026b8`。该结论绑定当前旧配置与当前实现；未来 best/seed 或 Node/source变化须重新核对。
4. 数据门检查24条有序结果，仅 terminal/timeout/truncated，且至少8 terminal；真实 mixedV8 内层要求完整赛程及 summary，接受这些状态并逐局验证，最终 manifest 的 `lineage.counts.search_policy_units` 对应 `native_search_policy-v1` 记录的 states 总数，与 v3 的128门字段一致。只有自然终局提供终局价值；timeout/truncated 可留合格近似访问策略但不产生自然终局值。具体未来批次的自然数、合格策略数及 split 条件尚不可预知，可能合理地无法通过门槛。
5. 真正首次运行还会验证每条现有轨迹、动作与模型证据；本次纯数据抽样比对不替代 V8 完整检查。新监督不会把旧 RETRY_EXHAUSTED job 当成同一个恢复任务，原 checkpoint 未改写；已保存超时仍是失败，不可变作自然胜负。

来源 SHA-256：

- `working/tools/prepare-native-generalization-loop-v3-20261122.mjs`: `b3511eef4b8ab833db9f63c212e7c3ee2406d27d3e018f5dd637d1ba27ebab50`
- `web/tools/run-native-selfplay-loop-v3.mjs`: `bf3d836a08d93399d66a4e01e8908d8ccd7179e9a4732a144d666edc73ada52f`
- `web/tools/prepare-native-generation-v3.mjs`: `1d8324d2bf584427c32b0aaa1970d3372574e244d60c2c7e7d631d44fad26504`
- `web/tools/run-native-pv-arena-v8.mjs`: `d25e1b5e071c68e8996fee6de2e8eece4ceadcc3744046df6419d383017ff57a`
- `web/tools/native-search-sampling-v1.mjs`: `465c48bb0da84bd42ae5a37595b2aedb9cfb31275ec08d83a4e035fe26738857`
- `web/tools/native-search-dataset-from-arena-v2.mjs`: `66f735bc21aa665658e0244e49275d00d2e250c62722426362f304f2e7ad4381`
- `web/tools/native-mixed-dataset-from-arena-v3.mjs`: `f592bf580c589323317cc1fc297807d19a63a16a0c26a05bf030b76168cf3bf3`
- `web/tools/supervise-three-player-job-v2.mjs`: `96fd4bfbc937e701b6a4bf0c0ee4ec9e269ab7a1ffce47f4881fc55ff9605e22`

## V3 离线包浏览器验收准备（2026-11-22）

新增 `web/tools/verify-native-pv-play-session-v3.mjs` 和 `web/tools/verify-native-pv-play-lab-v3-browser.mjs`。逐行动验证来自 v2 session 校验器（SHA-256 `ef84d67726e3d9e247c9f5bca9e1a972db1218eff4a55970b4f61ec79d3eadba`）：仅接受 v3 session 格式，搜索证明仍为 `lifeline-native-policy-value-search-v1`，预算约束不变，不改写旧棋谱。浏览器入口来自 v2（SHA-256 `47e107eb1de0fd67a4a47d88273ca0a266cdf9d5714c835b1e05011d9b2b2d77`），切换新包并检查新窗口和授权。

当前 v3 包版本 `de6e4757bf55002594fc208a98332b6b3891ebd6f9f0dbae591ba8fa685d3665`，候选 SHA-256 `b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637`；manifest SHA-256 `ea8c0fa444229366162c09af728bc9a39a367d0c3a3d62c314530c5d722ecc62`。浏览器脚本 SHA-256 `15fc79fb1c960f1310313af02ab089ce2e137c724a68672057c53298058d77f3`，session 脚本 `2207bf66bb473c81a1a788055b11fe617b670c0787793388a274832495abef6c`。

**未来准备命令**：仅在用户授权的新窗口内，填入该窗口的实际绝对路径及冻结 SHA，并确保 `$run` 不存在且其父目录已存在。先准备、不启动；之后使用准备结果打印的 `start_command`。执行占用同一总窗口，独立 v2 监督器限制该作业不超过120秒且不自动重试。

```powershell
$bundle = '<v3包绝对路径>'
$master = '<已有新授权窗口所在绝对目录>'
$run = Join-Path $master 'v3-browser-check'
$windowSha = '<冻结的compute-window.json SHA-256>'
$authorizationSha = '<冻结的owner-training-direction.json SHA-256>'
node web/tools/verify-native-pv-play-lab-v3-browser.mjs --prepare-job --bundle $bundle --candidate-sha256 b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637 --report (Join-Path $run 'browser-report.json') --run-root $run --window (Join-Path $master 'compute-window.json') --window-sha $windowSha --authorization (Join-Path $master 'owner-training-direction.json') --authorization-sha $authorizationSha
```

已验证语法、37项相对源码依赖可读取、合成 v3 棋谱的用户 PASS、跨版本拒绝和封印损坏拒绝；实际过期旧窗口被拒绝且未创建目录。新授权有效窗口下的 job 写入、真实 Chromium、AI 动作、逐行动搜索证据、离线恢复、手机或人类对局均未运行，不能称通过。额外合成 LEGAL_FALLBACK AI 动作及其 v1 搜索证据通过，并验证篡改根访问计数被拒绝；没有运行搜索或推理，其他真实 AI 决策来源仍待实际验收。

提交前仅移除浏览器验证器末尾多余空行，最终源码SHA-256为 `b50c7db15e08382b76bfb3a046da9e90a3f85bc12be7bfe01a984952d0c74473`；上列 `15fc79fb…` 对应无逻辑差异的测试版本。此后语法检查通过，未执行浏览器或推理。
