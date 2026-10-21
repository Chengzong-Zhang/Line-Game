# 棋盘形状和起点功能已上线

北京时间 2026-10-21 16:19:28，`web-board-shapes-20261021` 已在 [生命线](https://lifelinegame.cn/) 完成原子切换。缓存版本为 `20261021-boardshapes-release1`。

网页本地对局的 2–6 人均可选择三角形或六边形棋盘，以及默认、随机、自定义起点。三角形第 4–6 人依次使用外边中点；双人六边形默认占据 1、4 号顶点，三人占据 1、3、5 号顶点。失去与己方起点连线连接的棋子会被清除，起点周围一格的保护规则保留。

新选项位于“棋盘舱”，点击“开始对局”应用。联机房间继续沿用原有人数对应的棋盘和默认起点。本次保留生产 r4 的微信联机、加入房间、表情功能和 v1 AI 默认模型，没有上线本地另外开发的 AI 候选。

## 当前验证

- **PASS-CURRENT**：合并后的候选版本通过 19 项自动检查，包括规则、两种形状、2–6 人起点、保存/复盘、Worker、联机恢复和匿名棋谱处理。
- **PASS-CURRENT**：精确候选版本在本地实际浏览器中完成双人六边形随机起点、六人三角形自定义起点、真实通用 AI 落子、刷新恢复和复盘；该会话控制台错误/警告均为 0。
- **PASS-CURRENT**：公网 87 个资源（包括完整运行资源及发布清单）全部匹配 SHA-256；单独核验 `/` 返回当前入口文件。游戏及收集服务公开健康检查通过。
- **PASS-CURRENT**：服务器切换前后 3/4/5/6 人 AI 桥接检查均成功且未降级；游戏、收集、微信服务健康。三个服务 PID 均未改变，本次未重启服务、未修改后端或数据库。
- **PASS-CURRENT，范围受限**：Chrome 已显示正式站教学、Canvas 棋盘、起点圆环、舱室按钮及表情栏。完整线上交互自动验收未完成：内置浏览器及 Chrome 控制读取多次超时；延长单次时限后取得正式页面截图，随后的交互仍超时。
- **NOT-RUN**：真实手机、Safari、微信与网页双端完整对局验收。

SSH 在独立发布任务完成后中断（退出码 255）；切换成功收据已取回，随后公网全部资源和健康检查通过。未重试已完成的切换，也未把连接退出码误记为发布成功码。

## 发布范围与复现

发布以线上 `wechat-emote-20261021-r4` 的完整公开前端快照为基底，将本次功能合入其中。冻结时本地 Git 基线为 `e58eba321bff2f9689be771add6b50c625020806`，功能尚有未提交改动，因此此提交号不是部署资源的唯一身份。

功能源码及本地验证记录随后保存为提交 `82f4bf56c201a89a44c0faa3fd8962f5d37487a8`。线上版本包含对生产 r4 的合并，仍以下述资源清单和精确补丁为准。

以 [资源清单](../verification/web-board-shapes-release-20261021/release-manifest.json)、[精确生产补丁](../verification/web-board-shapes-release-20261021/production-overlay.patch)、[打包收据](../verification/web-board-shapes-release-20261021/bundle-receipt.json) 和 [自动检查](../verification/web-board-shapes-release-20261021/candidate-checks.json) 为复现依据。前端旧树 SHA-256 为 `bc4d5affd71510e191e573d2f8680a346950024d2c87d0e6c3b725190a9dc272`；新树为 `32cb87394508d0827ba1145044a8388115d9372237c66373b0599c9c6dee1d63`。

发布包只覆盖 29 个前端文件及发布清单。模型文件全部保持原样。原始上传包和 SSH 队列留在被忽略的 `local_artifacts/board-shapes-release-20261021/`，紧凑收据在 `docs/verification/web-board-shapes-release-20261021/`。

## 回滚

已在服务器同一文件系统的隔离目录演练准备、原子切换、回滚，回滚后整树哈希与演练前一致；演练没有切换生产页面。

旧生产前端完整保存在 `/home/ubuntu/line-game/.deploy-artifacts/web-board-shapes-20261021.rollback-web前端`。需要回滚时，在服务器运行：

```sh
python3 /home/ubuntu/line-game/.deploy-artifacts/web-board-shapes-20261021/atomic_frontend_release.py rollback --release-id web-board-shapes-20261021
```

工具会先核对当前与旧树是否仍匹配本次发布记录，发生漂移即拒绝操作。回滚只交换前端目录，不恢复数据库。回滚后应重新验证首页、旧资源清单及服务健康。
