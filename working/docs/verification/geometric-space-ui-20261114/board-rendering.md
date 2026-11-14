# 棋盘与空间渲染验收

本轮 B 按 `gpt-6.1-sol / xhigh` 配置执行。候选工作树为 `lifeline-alignment-20261031/line game`，分支为 `codex/geometric-space-ui-20261114`，比较基线为 `0d3e9e04`。

## 实现

- Web 二维棋盘、拓扑 atlas、深度曲面、Canvas 近似曲面，以及 Mini 二维与软件曲面接入统一深蓝制图色板。常规棋盘完整覆盖 15 席，拓扑按当前引擎支持的 2–6 席绘制。
- `BoardPresentation.js` 提供独立的 `full / quiet / off` 装饰设置及 `full / reduced` 动效设置。制图角标和刻度使用呈现数据，真实网格、节点、逻辑连接和领土继续使用引擎及投影模块数据。
- 选中使用带深色分隔的中性断环及四个短刻线，待确认使用白色虚线。蓝色与青色玩家保留自己的归属色。Mini 高对比模式为额外席位显示数字节点标记。
- WebGL 将真实连接绘为屏幕空间三角带，提供确定的线宽。实际网格继续使用线段。深度缓冲、曲面形态和领土面片使用原几何入口。
- 三维视图默认静止，提供显式旋转、拖动、双指缩放、滚轮、方向键、视角复位和 44 逻辑像素按钮。减少动态效果禁用自动旋转，隐藏页面暂停，恢复可见时按原旋转状态继续。静止视图分配零个旋转帧。
- 曲面呈现更新按实际几何输入指纹复用模型，语言、配色和装饰切换复用已生成面片。Mini 软件曲面缓存稀疏背景刻度像素，并复用图像及深度缓冲。

## 规则与几何验证

`verify-board-presentation-v1.mjs` 通过 15 个固定场景、每场景 6 个装饰与动效组合及 12,840 次 Web/Mini 实际棋盘命中。场景包含三角形、菱形、六边形、15 人六边形、全部已支持曲面与 atlas 回退、PASS 历史和终局。

逐项相等断言覆盖完整 `serializeEngineState`、历史、永久根集、行动方、合法动作、正式 `area`、`displayArea`、赢家、曲面采样、真实节点、逻辑连接与命中映射。额外断言核对 15 个真实 Web 节点颜色互异、Mini 全部身份及高对比标记、WebGL 真实连接三角带和独立操作轮廓。

从精确基线抽取并按 LF 规范化后，Web 与 Mini 的 `buildSurfaceCells` 函数正文分别与候选逐字相等。

| 模块 | 原函数与候选共同 SHA-256 |
| --- | --- |
| Web 曲面几何 | `3ec0390ef62ca1051d16c0622675a9e97fa8248e10dde0ece10995f1e3f74037` |
| Mini 曲面几何 | `dbc649fb6bdf40d24f48e9842aa6e11b2ef12ada019a4af4147d6a7ea90100f5` |

以下命令在仓库根执行并通过。

```text
node web/web前端/tests/verify-board-presentation-v1.mjs
node web/web前端/tests/verify-topology-controller-render-v1.mjs
node web/web前端/tests/verify-topology-surface-visual-v1.mjs
node web/web前端/tests/verify-topology-graphic-editor-v1.mjs
node web/web前端/tests/verify-topology-territory-uniformity.mjs
node web/web前端/tests/verify-territory-v2.mjs
```

Mini 的 `topology-canvas-setup`、`topology-software-surface-cache`、`topology-surface-software`、`topology-latest-moves`、`replay-branch` 专项共 26 项通过。`topology-territory-uniformity` 的 2 项另行通过，覆盖白底与产品暗底、单面与重叠面各自的精确一次 20% 合成参考色。实际 Chrome 软件曲面像素验证包含遮挡、绘制顺序、旋转，以及原生适配中的暂停、拖动、双指缩放、滚轮和返回。

## 绘制证据

原始绘图、日志及测量脚本位于 `working/tmp/geometric-board-20261114/`。成对图片前缀为 `baseline-composited-` 与 `candidate-composited-`，场景为 `web-2d`、`web-atlas`、`mini-2d`、`mini-surface`。Web 图片合成真实的静态和动态 Canvas 层。

二维常规场景固定为 N15、6 人、36 手和 900×650 Web / 390×620 Mini 画布。曲面使用同一 torus 局面及 320×320 画布，固定 yaw 0.45、pitch −0.3、zoom 1。两组图片已目视检查。完整产品页面浏览器证据参见同目录主控及独立审查记录。

## 性能

最终成对测量使用精确基线模块与当前模块、同一冻结快照、同一 Windows 主机、Node v22.22.3 和 `@napi-rs/canvas`，预热 3 次、交替顺序测量 24 次。最大常规棋盘为 N15、15 人、631 个真实点、48 手、64 条实际逻辑边。N15 torus 与 double-torus 开启领土，旋转缩放使用相同序列。

最终数值及依赖哈希见 `working/tmp/geometric-board-20261114/paired-performance.json`，原始记录见同目录 `paired-performance.log`。

| CPU 场景 | 基线 median / p95 ms | 候选 median / p95 ms |
| --- | --- | --- |
| Mini N15、15 人、领土开启 | 5.570 / 7.129 | 5.540 / 6.543 |
| N15 torus、旋转缩放、full | 35.763 / 40.334 | 38.572 / 70.393 |
| N15 double-torus、旋转缩放、full | 59.858 / 74.911 | 68.033 / 76.732 |
| N15 torus、zoom 1、quiet | 35.583 / 43.915 | 34.750 / 37.914 |
| N15 torus、zoom 1、off | 34.329 / 39.442 | 33.953 / 40.374 |
| N15 double-torus、zoom 1、quiet | 55.617 / 78.130 | 64.303 / 85.715 |
| N15 double-torus、zoom 1、off | 54.529 / 71.658 | 53.721 / 86.426 |

100 次命中一组的 median / p95 从 4.693 / 6.777 ms 变为 4.668 / 6.422 ms，候选折算单次约 0.0467 ms。该值测量纯命中计算，页面输入到可见反馈由主控浏览器记录覆盖。

首次布局加绘制或已生成几何后的首次绘制，二维为 23.925 → 22.073 ms，torus 为 119.451 → 96.318 ms，double-torus 为 147.651 → 159.356 ms。两组曲面共用的几何准备另耗时 2.382 s 和 5.178 s。

本机 CPU 绘制采用二维 16.7 ms（60 Hz）、最大软件曲面预览 83.3 ms（12 Hz）的参照预算。full 的两项软件曲面 p95 位于该预览预算内，double-torus 的 quiet/off p95 为 85.715 / 86.426 ms。full 的 torus / double-torus median 分别增长约 7.9% / 13.7%，torus p95 存在明显离散增长。24 次交替测量如实保留该尾部结果，V8 GC、系统调度和后台活动对尾部样本的贡献尚未单独量化。

quiet/off 使用固定 zoom 1，full 使用旋转缩放序列，各项均与自己的同输入基线配对。装饰设置继续绘制同一套真实曲面数据。静态默认与显式旋转控制避免闲置连续绘制，实际设备的预览帧率继续按宿主核验。

320×320 软件曲面的图像与深度工作数组均为 819,200 字节。候选另缓存稀疏刻度索引及颜色，`Uint32Array` 像素视图共享图像存储。该数值覆盖工作数组容量，进程、浏览器、GPU 总内存由宿主测量继续核对。

可版本化测量脚本为 `web/tools/measure-geometric-presentation.mjs`，支持显式基线与输出目录，沿用相同场景、预热、交替顺序、24 次采样及统计计算，并在复测收据中保留逐轮样本。已执行 `node --check`。本次收据继续对应原执行脚本，整理后的脚本可写入独立复测文件。

```text
node web/tools/measure-geometric-presentation.mjs --baseline "working/tmp/geometric-space-ui-20261114/baseline" --output "working/tmp/geometric-board-20261114/paired-reproduction.json"
```

主控已实际执行上面的整理后脚本，退出码为 0，逐轮样本保存到独立的 `paired-reproduction.json`。本次复测的最大二维 median 为 3.715 → 3.518 ms，torus 旋转缩放为 36.151 → 37.271 ms，double-torus 旋转缩放为 50.635 → 52.063 ms。double-torus quiet 的 p95 为 85.936 → 92.163 ms，off 为 72.048 → 74.319 ms。两次测量均保留，尾部超预算与运行波动继续按实际数值披露。

## 验证环境

本记录覆盖源码、Node/mock、原生 Canvas 及隔离 Chrome 软件曲面验证。微信开发环境、微信宿主和真实设备的触控、GPU 与内存体验由最终平台验收记录继续核对。
