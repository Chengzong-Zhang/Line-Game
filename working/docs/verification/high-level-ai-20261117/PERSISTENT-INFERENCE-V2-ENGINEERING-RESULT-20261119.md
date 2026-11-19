# 常驻推理 V2：实现与工程检查

2026-11-19 晚。**已经实现隔离的 V2 推理引用、常驻 Worker、动作适配及后续真实检查入口；构造边界和 mock 通信检查通过。尚未运行 V2 的真实模型数值/搜索对照，不能宣称已经提速或增强棋力。** 原十小时计算窗口不延长，没有新训练或对局。

## 实现

- 权重由同步复制的原始字节解析并私有保存在闭包内。构造时校验哈希、候选结构及全部权重；后续 `scores` 保留 V1 算术与输入检查，不再逐次扫描权重。旧 V1 开放接口没有改动。
- 常驻 session 惰性启动，首请求包含模型读取和初始化。每请求仍由完整历史状态重建引擎和搜索树，只复用模型和纯 evaluator。请求/模型/actor/状态/搜索配置核对，超时、取消和异常关闭 session；并发第二请求被拒，原请求继续。
- V2 adapter 复用旧动作/根访问/来源校验，并单列 V2 transport 证据。它没有接入旧 arena 或普通产品。原窗口和旧 C44ae、d0 试玩没有被新模型替换。
- Terra xhigh 分别实现推理引用和常驻通信，Terra high 独立审查；root 完成 adapter、集成检查与输入模板。审查发现的截止竞争误分类和 BUSY 误伤首请求已修复。

## 实际检查

以下命令均 exit 0；没有执行 `scores`、原生规则计算、真实 Worker 搜索或对局：

```text
node web/tools/verify-native-policy-value-trained-reference-v2.mjs
node web/tools/verify-native-pv-arena-session-v2.mjs
node --check web/tools/native-pv-arena-adapter-v2.mjs
node web/tools/verify-native-pv-arena-adapter-v2.mjs
```

分别覆盖构造时输入快照/错哈希/错 shape/非 float32/共享字节拒绝，连续请求复用、初始化等待、截止与 error/exit 竞争、取消和关闭，以及 mock 动作/transport 重放验证。源码算术文本对照只说明所比较代码未改变运算顺序，不代替真实数值 parity。

真实检查 CLI 和新窗口准备器均通过语法/纯元数据检查；使用实际已过期窗口时均 exit 1，未创建检查输出或新赛程。纯元数据 positive fixture 是明确标为测试用途且已过期的文件，不是新的授权窗口。完整命令、返回状态和九份源代码 SHA 见同名 JSON。

## 新 b76 离线包

复用原 builder 已构建 `working/tmp/high-level-ai-20261117/native-pv-play-lab-v2/c1d8c62617034bb29aef48263cdb41f9111b992b9015d37b144b79f04d6744b2`，候选为 `b76e4e05bf53a3acc99d60de443180736bd773ed7405d0c02ad0f244f1445637`。独立只读审查确认139/139资源与 manifest 的大小、SHA相符；旧 d0 的139项与旧 C44ae 的137项也各自相符，三个目录独立。

新包状态为 `BUILT_NOT_BROWSER_VERIFIED`。它仍用已存在的浏览器计算路径，不包含新的 Node 常驻 session；构建仅执行文件/候选结构验证，没有前向或对局。不能把 d0 包的浏览器通过结果转给 b76，也不能将资源哈希检查称为浏览器或手机验收。

## 下一项真实验证已准备

见 `working/task/high-level-ai-20261117/PERSISTENT-INFERENCE-V2-FOLLOWUP-PROTOCOL-20261119.md`：建议新增共同最多一小时，先用至多十分钟进行三个固定训练链状态的 V1/V2 数值与16次模拟对照，再以旧 V1 路径执行 b76 对 d0/M3 的两个新前缀换座八局。代码遇数值不一致停止 V2，阶段/八局未完成如实保留 partial，不训练新模型、不发布。

用户尚未批准新窗口；计划模板 `windowSha256:null`。程序的窗口/哈希校验不独立认证聊天授权，总控收到明确答复后才创建窗口。真实同时间模拟量、棋力、设备、长期恢复和硬时限均没有由本轮 mock 证明。结束路径仍有同步状态比较或进程清理，不能将设置十秒参数当作硬实时证明。
