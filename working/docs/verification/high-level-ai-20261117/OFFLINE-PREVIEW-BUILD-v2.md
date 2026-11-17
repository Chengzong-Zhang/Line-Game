# 离线预览候选 v2 构建收据

- 来源提交：`61d677ba0fbb3c5da195dca33090da7d32ceb119`；构建命令 `node web/tools/build-ai-offline-preview-20261118.mjs`，退出码 0。包内 `OnlineApp.js` 与提交内容逐字节相同（SHA-256 `f7421992240dbe4c01548e72563e029a910153560e31c20fd750720d3a392b95`）。
- 内容版本：`c27c2a22518490faaa7cac7e6fcd7f6859fd16fc35c60d30f89c973775a052c6`；完整候选位于忽略目录 `working/tmp/high-level-ai-20261117/offline-preview/<版本>/`。v1 候选与收据保留。
- 359 个预缓存资源共 48,813,591 字节，连同 worker 和 manifest 共 361 个文件；逐项字节数、SHA-256 和文件集合检查通过。manifest 自身不含自哈希，独立哈希为 `1e4a1c0d8b7db1f5cb9cd789593ff987e4b770597bb09ad55b1e09265df1b5a9`；worker 哈希为 `df213df0b1fcb315b2cea7974cefd5edb8b6d6146eb2ce51f0f429ee9a1a604b`。
- 17 个双人模型清单资产及 1 个多人模型资产均存在且哈希一致；缺失模型 0。最大单文件 3,027,432 字节。文件名检查未发现日志、环境或私钥文件；文本私钥标记 0。该扫描不等于全面秘密审计。
- Vue 3.5.44 主文件 SHA-256 `e0a2a0866a8de8887542e24f3c218aad3d907b88f30966068792ba992296dc9f`；MathJax 3.2.2 入口 SHA-256 `0a6ded5abbce13331658dd239f34382abd06492c74b71b61e8caa8112ec55fa5`。完整 MathJax es5 树逐文件纳入清单；许可证在包内 `legal/vue.txt`、`legal/mathjax.txt`。
- 配套机器可读收据为 `OFFLINE-PREVIEW-BUILD-v2.json`。上述只验证构建文件，未启动服务或浏览器，不能证明离线缓存安装、断源重载、对局恢复、性能或手机真机行为。