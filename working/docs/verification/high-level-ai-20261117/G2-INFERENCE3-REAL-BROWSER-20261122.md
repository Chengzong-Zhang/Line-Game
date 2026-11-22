# 第二代提速试玩候选

候选bfc28d…7f0e7a已用独立builder和worker打包，版本71927bf10eb955c748a9925cc1936fc73093ac5de3adabab1a9753eb8ddc0fa3。模型、territory-v3、双人三角11、原搜索和10秒外限保持，推理改用经逐位比较的V3。139资源、33模块静态验包通过，闭包明确排除推理V1/V2；不复制应用或改变公开session-v3结构，存档前缀含inference3和候选SHA。

真实Chromium独立job 5c85315742e9adde25daae21536095d6673fb5b6ea4c4fbdcb5bf0a0828083f3完成，PASS_SCOPED_REAL_CHROMIUM，21.155秒、两场景、errors=0。黑/白各一个真实AI动作，绘制机会7583.2/7595.1ms，分别548/488模拟；仅是两个初始场景的响应证据，不能外推手机或全部局面。离线恢复、PASS、暂停、悔棋按原脚本通过；两份导出另经同原生引擎重放，2 sessions/3 actions/2 AI/1脚本human/1 PASS，无完整真人局。

本机试玩地址为 http://127.0.0.1:8917/web/tools/relation-play-lab-20261118/index.html ，Python静态服务PID45096只绑定127.0.0.1，目录限制在该不可变包；HTML和mjs响应、MIME与实际提供的candidate SHA已核对。旧页面、旧包、旧存档和外部服务未替换。这不是外部发布、手机验收或产品晋升。后台终评仍用冻结V2，不能把单独推理短基准说成终评棋力增益。
