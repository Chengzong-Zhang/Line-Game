# 原始数值对照脚本归档

本目录保存本次实际执行的脚本原字节，文件名增加 `.txt` 以避免误执行；`.gitattributes` 禁用换行转换。它们是历史证据，可能覆盖同名输出，**只应在一次性隔离副本执行**。未归档原始对局、模型权重或原始输出。

| 归档文件 | 原执行用途 | SHA-256 |
| --- | --- | --- |
| `probe-v1.mjs.txt` | 从真实 pilot 原生回放并生成状态 | `bc7372a14bc45997f3444310607a133721c87ae0c27944d57ccb712bc37a273d` |
| `capture-model-free-parity-v1.mjs.txt` | 修前 Web 编码、logits 和先验 | `1aaff04ce479f75345d94c9d25557e2f760b55fa83ffb58458e6b9a478b45245` |
| `compare-model-free-parity-v1.py.txt` | 用现有 Python 类及 F32 生成参考和修前比较 | `8edfef906fb1b72ed6e8433b1fccc0a227c964b8199c5f36c3aaea74283b824b` |
| `capture-model-free-parity-after-v1.mjs.txt` | 修后 Web 编码、logits 和先验 | `8e639e6e97ff833b1ba518f7beca3ddefa0228319ca288ed4f12220ea470ef73` |
| `compare-model-free-parity-after-v1.mjs.txt` | 检查同输入、同合法 mask 与修前 Python 参考值 | `1db8ff6d59617c5f0210181115756a4bab2e1ecc40ce6dbe5828c40855ecae7b` |

## 输入与边界

脚本要求本地原始 pilot checkpoint `working/tmp/high-level-ai-20261117/arena/g11-pilot-20261117-v1/checkpoint.json`，SHA-256 为 `00c3843158293db2347827b5bdfe94b04070403c7174302c0e4d2ea4e9f00c51`。它不入 Git，因此仅 clone 本仓库不足以完整重现本次五个局面；必须另行取得此原件并验证哈希。第一个脚本校验 checkpoint 的完整性和逐步状态 hash，生成 `working/tmp/high-level-ai-20261117/neural-compatibility/states.json`，其原始 SHA-256 为 `c34df49283e96157481ce80c55b2470b53797a9383b28d61087b7c373ad717d7`；后续脚本使用该文件与同一 checkpoint。状态是 pilot 的前缀 0、1、6、11，另从第 6 步前缀原生执行一次 PASS 分支。环境和实现差异可能造成后续浮点输出字节不完全相同；先检查身份再比较数值。

其他输入是仓库内模型 manifest、其对应的五个 `.f32` 资产，以及 `GameEngine.js`、`ResearchAI.js`、`ModelFreeAI.js` 和 `research/iclr2027/lifeline_rl/model_free/` 源文件。每个 F32 在 Python 对照时校验清单 SHA-256；各模型权重 hash 亦记载在 [修前报告](../MODEL-FREE-PARITY-v1.json)。状态生成还依赖 [原始路线清单](../EXISTING-AI-ROUTES.json)（SHA-256 `ca50d6a118f51a03a34acb228bf98c8792b5ddd39225f2fd9f0583bf0ef33392`）。

修前 `ModelFreeAI.js` 的 SHA-256 为 `ce35499d10afe9e9c582b9970930e70eb093786b4d1c302b40077f6e390ecf5d`，与 Git `803273a1645a71debc43c8bb1bab59c3a6104e40` 的该文件一致；修后为 `3c4789f55912a240ff0174c58567d479ca1e1b953b371639a3ba7665a3141a92`。修后字节需从包含本次修复的版本取得并事先核对，不要假设任意后续 HEAD 相同。两次均使用相同的 Web 捕获输入和 Python 当前类；这不验证独立 Python 编码或历史 checkpoint 的运行时代码。

## 执行方式

环境：Windows x64，Node `v22.22.3`；Python Anaconda `3.13.5`，PyTorch `2.7.1+cu118`，NumPy `2.2.6`；脚本使用 CPU 并将 PyTorch 线程数设为 1。从仓库根目录的**隔离副本**执行下列 PowerShell；先准备上述 checkpoint、清单、权重和匹配源码。原 probe 必须复制到 `web/tools/`，因为其相对 import 依赖此路径。修前 capture 和 Python 脚本会覆盖临时输出和 `MODEL-FREE-PARITY-v1.json`；原 probe 会覆盖 `NEURAL-COMPATIBILITY.*`。因此不得在保存原报告的工作树直接运行。

```powershell
$baseline = 'working/docs/verification/high-level-ai-20261117/baseline'
$scratch = 'working/tmp/high-level-ai-20261117/neural-compatibility'
New-Item -ItemType Directory -Force $scratch | Out-Null
Copy-Item "$baseline/probe-v1.mjs.txt" 'web/tools/probe-existing-ai-models-20261117.mjs' -Force
Copy-Item "$baseline/capture-model-free-parity-v1.mjs.txt" "$scratch/capture-model-free-parity-v1.mjs" -Force
Copy-Item "$baseline/compare-model-free-parity-v1.py.txt" "$scratch/compare-model-free-parity-v1.py" -Force
Copy-Item "$baseline/capture-model-free-parity-after-v1.mjs.txt" "$scratch/capture-model-free-parity-after-v1.mjs" -Force
Copy-Item "$baseline/compare-model-free-parity-after-v1.mjs.txt" "$scratch/compare-model-free-parity-after-v1.mjs" -Force
# 先把 SHA-256 为 3c4789... 的修后 ModelFreeAI.js 保存为 $scratch/ModelFreeAI-after.js。
git restore --source=803273a1645a71debc43c8bb1bab59c3a6104e40 -- 'web/web前端/ModelFreeAI.js'
Get-FileHash 'web/web前端/ModelFreeAI.js' -Algorithm SHA256
node web/tools/probe-existing-ai-models-20261117.mjs
node "$scratch/capture-model-free-parity-v1.mjs"
& 'C:/Users/zcz/anaconda3/python.exe' "$scratch/compare-model-free-parity-v1.py"
Copy-Item "$scratch/ModelFreeAI-after.js" 'web/web前端/ModelFreeAI.js' -Force
Get-FileHash 'web/web前端/ModelFreeAI.js' -Algorithm SHA256
node "$scratch/capture-model-free-parity-after-v1.mjs"
# 在隔离副本保留原报告，并为独占创建的新结果腾出路径。
Move-Item "working/docs/verification/high-level-ai-20261117/MODEL-FREE-PARITY-after-v1.json" "$scratch/MODEL-FREE-PARITY-after-v1.original.json"
node "$scratch/compare-model-free-parity-after-v1.mjs"
```

每一步均需确认退出码为 0、检查上述完整哈希并在失败时停止。最后的比较器以独占创建方式写 `MODEL-FREE-PARITY-after-v1.json`，上面的移动只在隔离副本保留一份原报告；不能删除或覆盖正式工作树中的证据。原始修前参考及输入哈希、实际运行耗时和范围分别在 [修前报告](../MODEL-FREE-PARITY-v1.json) 与 [修后报告](../MODEL-FREE-PARITY-after-v1.json) 中。
