# 第二轮候选隔离离线对战验证

这是总控真实浏览器交互加独立文件重放的有界工程结果，不是真人棋力验收。候选 `fb8dc0fda61c9b35a0fe6cc6c034a3cc2a6e6a90d66afffa498ee0d36b4d975b` 未进入普通四档，`runtime_admitted=false`。

## 实际操作与范围

首包 `d13ff516a8fd7e60f9884d973130323b62cb64a08ffafa1f198e352d0767dfd5` 完成133资源准备、先手实际落子和AI回应、导出、停止独占8899源服务、刷新、关闭后新建同URL标签页、恢复、悔棋、继续、主动PASS和AI回应，以及后手新局。停止源服务后端口Listen数为0，记录在原始目录 `source-stop-check.json`。刷新前、刷新后和新标签后的三份导出逐字节相同，SHA `67b2797a63c21f2d3a12b5f82cdc3f46a7c535f48500e08d13c3c3df583f004b`。

终局验证从已完成开发对局 `opening-c-black-1-white-0` 提取7步合法前缀，经页面“恢复棋局”导入后继续并主动PASS，原生结算19:2、BLACK胜。该前缀及结果来自受控fixture，不能叫用户真人完整对局或模型棋力获胜。文件重放实际观察到自动skip；不推断浏览器所有自动skip边界均已覆盖。

真实浏览器暴露了恢复后残留上一局AI耗时，以及终局导出/恢复仍提示继续的问题。已局部修复：成功install后清空旧计时；终局导出仅提示“棋局已导出。”，终局本机恢复和导入分别提示正确终局文字。失败不清空原棋局计时，正常AI计时继续使用实际本次请求。

最终包为 `f30ea250c04dce65208a6d196e5bd6f681a68c40e0a587ceda02a9ed0b5f4b03`，app源码SHA `66818b8cb74a03dc844f7703b8a079aea1a9051f22982ae2e97a81811f82a250`。浏览器已实际确认：后手新局AI先行、出现本次耗时后导入终局而旧计时消失、终局导出提示正确、再次停止源服务并刷新后恢复终局，继续/PASS均禁用。最终页保留为本机隔离试玩入口。

打开最终包时一次浏览器控制调用等待300秒后失败；按公开接口恢复连接后发现正确新包已加载。没有以该超时调用当作验证成功。全页截图接口一次失败，随后公开AX+截图接口成功保存。最终页面捕获的应用warn/error列表为空；工具层先前出现的Statsig警告不作为应用错误结论。

## 数值与原生重放

首包和中间文案包各有120状态的打包Node全logits/合法mask比较，96/24计数与有限教师目标指标一致；后一次结果SHA `fc82ef78e8cdf6ab3482d71156c7cb85c2c8096b8dee06c6b69b45d67229297e`。最终仅增加两处终局恢复文案，builder重新封口并完整逐资源校验，原生导出核验器再次检查最终133资源与candidate身份；没有把前包的Node执行说成最终包重新跑过120状态。

实际命令：

在本工作树运行 `node working/task/high-level-ai-20261117/verify-relation-browser-evidence.mjs --bundle 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/high-level-ai-20261117/relation-play-lab/f30ea250c04dce65208a6d196e5bd6f681a68c40e0a587ceda02a9ed0b5f4b03' --raw-dir 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/high-level-ai-20261117/browser-relation-20261118' --output 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/high-level-ai-20261117/relation-browser-native-replay-20261118.json'`

exit0，`PASS_NATIVE_REPLAY_AND_IDENTITY`，原始结果SHA `220b9c1843ec06b5b17a0292df369172a00080da430b64f5aab95e37be28c505`。紧凑副本见 `RELATION-PLAY-LAB-BROWSER-REPLAY-20261118.json`。它核包/候选/设置、完整性、fresh原生逐动作、完整终态、离散area与前三份字节相等；AI元信息和计时仍是自报，不据此认证实际推理或测量。浏览器动作由总控工具观察另证，共享原生实现不是独立规则证明。

原始目录：`working/tmp/high-level-ai-20261117/browser-relation-20261118/`。最终截图 `final-offline-terminal.jpg`，SHA `5c93258c21e1d26218a3a7288ccadde535a8bc1931a8e9d6452ede7fcf03890e`。原始数据、包和截图留本地，不入Git。

## 仍未验收

本轮没有故障注入验证该实验页的超时/取消/迟到结果全部分支，也没有所有浏览器自动skip场景、整机断网、浏览器进程重启、存储回收、手机安装或iPhone完整可见触发到动作上屏十秒证据。两次animation frame只表示绘制机会。旧普通页的相关回归不自动转移到这个新宿主；正常对局功能验证不能代替独立留出、真人盲测或产品准入。

收尾12:35:21 +08:00再次只读检查：8899端口Listen数量0，已完成的校准器/轨迹转换器Node进程数量0。原始记录为 `browser-relation-20261118/final-source-stop-check.json`；它补充当前停源状态，不替代先前浏览器操作记录或独立设备离线验收。
