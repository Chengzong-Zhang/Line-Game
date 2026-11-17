# 离线预览候选构建收据

- 来源提交：`33bb5978e797f09690540d8431b899f315d693d9`；构建命令：`node web/tools/build-ai-offline-preview-20261118.mjs`，退出码 0。
- 候选版本：`df99d61b14dc7eca4d8bada6205ba42d605fea2f4c054b32f34eb13eac5a31d9`；完整文件和清单位于本地忽略目录 `working/tmp/high-level-ai-20261117/offline-preview/<版本>/`。
- 359 个预缓存资源、48,813,575 字节；另有 worker 与 manifest，共 361 个文件。全部文件的大小和 SHA-256 与清单比对通过，无未列出的文件；manifest 自身不含自哈希。
- manifest SHA-256：`7426a1d9186d859568f9fc80e6d73a77c75764ad27282595d30e735cc1e9de8a`；worker SHA-256：`f99f0edc68341268c2f716f3a53c900842ca022aaef9e373cb9f30bd2c9cfdd8`。
- 清单引用的 17 个双人模型资产和 1 个多人模型资产均存在且哈希一致；missingModels 为空。最大单文件为 GAIL/GAN/PPO 权重，各 3,027,432 字节。文件名检查未发现日志、环境文件、证书私钥文件；文本文件未发现私钥标记。此扫描不等于全面秘密审计。
- Vue 3.5.44 主文件 SHA-256：`e0a2a0866a8de8887542e24f3c218aad3d907b88f30966068792ba992296dc9f`；MathJax 3.2.2 入口 SHA-256：`0a6ded5abbce13331658dd239f34382abd06492c74b71b61e8caa8112ec55fa5`。完整 MathJax es5 树包含于文件清单并逐文件验证；许可证位于包内 `legal/vue.txt` 和 `legal/mathjax.txt`。
- 全文件检查使用 Python 读取 manifest 中每个文件、计算 SHA-256 和字节数，并比较实际文件集合；另核查四份模型 manifest 的 18 项资产。检查针对生成包，不证明浏览器缓存安装或手机设备行为。
- 本次未启动静态服务或操作浏览器；完整缓存安装、断源冷启动、恢复、对战以及真机验收均待负责人执行。
