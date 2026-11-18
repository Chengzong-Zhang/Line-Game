# 新 C 候选已接通浏览器离线真人对战

候选仍是本轮训练的 `44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9`。本次没有新训练、采样或批量棋力评估。复用已有实验对战界面的先后手、PASS、悔棋、存档与导入导出，只在新输出包中接入正常 trained C 加已修复的原生搜索。

当前本机试玩：<http://127.0.0.1:8879/fa269a93f29af2c81d80982fa1d9d2cdec69f5f6e51ad23a6db8207366e9ad06/web/tools/relation-play-lab-20261118/index.html>。已保留在本聊天浏览器中，可直接操作。第一次须等待“离线资源已就绪”；本次该浏览器已缓存完成。地址仅指这台电脑，不是公网或手机访问地址。

## 实现

- 新增纯浏览器同步 SHA-256 和原生快照深比较原语。构建时仅将搜索、立即胜证明、evaluator 三个模块的 Node import 重接到该原语，算法正文不改。正常 trained loader 与数值推理复用，不调用 test-only 张量接口。
- 新 C Worker 在完整原生状态上运行根覆盖、叶 PASS 胜证明与 64 次上限 PUCT。沿共享宿主保留排队、加载、接受和绘制的整步十秒预算，以及取消/悔棋请求身份。导出保存真实搜索来源和三类叶计数，不伪造 logits 或教师标签。
- C 使用独立本机存储键和会话格式，B 缺省行为保留。普通产品档位未切换。
- 实际窄屏检查发现共享实验容器缺少定位，导致 Renderer 的绝对定位画布盖住标题；给 `.board` 添加 `position:relative` 修复。原包保留，生成新内容寻址包；最终包与已做数值对照的上一包仅 HTML 一项不同。

## 实际验证

1. `node web/web前端/tests/verify-native-browser-primitives-v1.mjs` exit0：标准 SHA/UTF-8/分块/边界向量与 Node 对照，以及实际 g5/g11 快照、Map/Set、变异等比较。
2. `node web/tools/verify-native-pv-play-lab-v1.mjs ABS_BUNDLE ABS_REPORT` exit0：137 项包资源核对；三个固定原生输入、同一 C 候选的 Node 与浏览器改接版本根统计和动作完全一致。覆盖初始状态、真实高 PASS 先验败局以及立即 PASS 胜。这里只是工程探针，不是棋力对局。
3. 真实浏览器实际落子：C 执先手、后手均回应。完整到绘制机会约 1.23、1.30、1.25、1.52、1.33 秒；立即胜 PASS 另约 0.16/0.17 秒。不是所有局面或硬件的最大延迟保证。
4. 两次明确停止本任务的本地 HTTP 服务后，浏览器仍从缓存刷新、恢复完整棋局、继续新 C 运算并自然终局。保存/恢复前的对局 body 校验值相同。
5. 悔棋撤回人类行动及后续 AI；思考中暂停后导出为零行动，恢复后恰好一次 AI 行动。导出终局再通过本地文件选择器导入恢复成功；终局刷新后禁止继续。
6. 430×932 的桌面窄屏检查：client/scroll width 均415，无横向溢出，画布393px位于395px棋盘内，标题不再被覆盖。已恢复默认 viewport。这不是 iPhone/Safari 实测。
7. Terra high 对八份真实 UI 导出做同源原生重放：17次行动、4次PASS、2个终局，完整 actor/history/根与最终状态、合法根/来源/visit计数均通过。导出有重叠，不能算八局独立比赛；该重放本身不认证模型加载字节或实际算过搜索。实际模型来源另由包内原始 SHA、正常 loader 和构建记录绑定。

最终包版本 `fa269a93…`，137资源。初版数值对照包 `e1ebd483…` 与最终包仅 `index.html` 定位样式不同，所有决策模块与模型字节相同。详细 SHA、各阶段原始导出摘要与截图 SHA 见 `NATIVE-C-BROWSER-PLAY-RESULT-20261118.json`；包来源见 `NATIVE-C-BROWSER-BUILD-RECEIPT-20261118.json`，重放见 `NATIVE-C-BROWSER-SESSION-REPLAY-20261118.json`。权重、缓存、截图和原始棋谱留在 local，不进 Git。

## 运行与边界

构建命令：`node web/tools/build-native-pv-play-lab-v1.mjs --candidate ABS_CANDIDATE --fit-receipt ABS_FIT_RECEIPT --candidate-sha256 44ae79ca826ef518acbd75a9508ed4ad1c62fb4318ae2551e3a5a474e2b20fe9`。

本地预览服务目前为仅绑定127.0.0.1的临时开发进程，端口8879（进程61120，工具会话97571）。直接本机HEAD核对为200；机器代理下首次curl返回502，改用`--noproxy 127.0.0.1`后确认真实本机服务。首次浏览器缓存完成后可以离线使用；重启电脑后的首次服务需要重开，不能据临时服务声称已发布。

需要重开时，在本工作树运行：`C:/Users/zcz/anaconda3/envs/rl310/python.exe -m http.server 8879 --bind 127.0.0.1 --directory "working/tmp/high-level-ai-20261117/native-pv-play-lab"`。该目录只放本次生成的离线预览包，不使用整个仓库或用户目录作为服务根目录。

本阶段补齐了新 C 的可试玩入口。用户真人胜负/盲测、iPhone 真机离线与十秒验收、稳定强度、策略学习和扩展模式仍未完成，整体 Goal 保持 active。这里故意 PASS 的终局是功能测试，不是击败用户的棋力证据；这些工程导出不回灌产品训练。
