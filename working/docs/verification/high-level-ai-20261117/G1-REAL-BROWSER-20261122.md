# 新第一代模型的真实浏览器检查

候选8a20937f…的独立离线包 `28b960de34ce7b19d736d80c708254626b0fb629513dca273f49e564ca14ff8b` 已构建，139资源；未改旧b76包或C44ae页面/存档。绑定原共同00:30截止的单次独立监督job SHA `9405efedaad437bad6d3da39f59151a6bbe8e274a4bf13ae00e96eed7547dd47` 完成，真实Chromium报告 `PASS_SCOPED_REAL_CHROMIUM`，24.173秒、2场景、errors=0。

两个场景各运行一个真实原生AI Worker搜索，黑/白各一手；覆盖离线资源与恢复、PASS、暂停、悔棋。两个导出由单独CLI使用同原生引擎逐行动重放通过：2 sessions、3 actions、2 AI、1 human脚本动作、1 PASS；没有完整棋局或真人对手。重放不会重新计算搜索或推理。

浏览器使用全新临时profile与127.0.0.1临时origin。命令参数、job、逐场景导出和原始报告保存在 master/v4-g1-browser-check；紧凑JSON保留候选/包身份和两手返回、接受、绘制机会时延。只证明此桌面浏览器路径可运行，不证明广泛10秒响应、iPhone、强度准入或发布。
