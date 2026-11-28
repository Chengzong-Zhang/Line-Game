# 小游戏核心整合，第二轮

状态：`PASS_LOCAL_MINIGAME_CORE_R2_DIFFERENTIAL`。

已将本轮前驱 DAG 子树包络和实时最佳周长界合入小游戏核心，保留小游戏已有的最外层路径包络、周长剪枝和多人攻击后重连修复。仅修改小游戏工作区的 `web/web前端/GameEngine.js`，未改渲染、Worker 或会话文件。

- 共同基线：`1545a4678e488057d70b5b3f038a42c9393b17b125afb2e45f769acd45d85b5c`
- 小游戏整合前：`36a29ec9aea590cf790fae6f8e36d486ff90574e5e1a4bbaa54a543661fde06b`
- 整合后：`b97a09d18c701ca5290fe993f582152ddc38fa3144307603f1056f2edeac14d0`

使用三方合并得到候选，只在三处新增剪枝重叠上逐点解决冲突：将精确周长表达式移到外层供生成器读取、接入子树枚举和原有回退、扩充原生方法引用保护。相对小游戏整合前源码为 75 行新增、4 行删除；解决后的文件恰与 Web 候选逐字相同。写入前分别核验小游戏现有文件和合并候选的 SHA-256，避免覆盖其他并行工作。三份源快照和未提交的合并候选保存在主仓 `local_artifacts/parallel-performance-20261022-r2/minigame-core-merge/`。

`verify.mjs` 复用第一轮已冻结的完整引擎验证器，仅替换源文件、小游戏自身整合前基线及独立输出位置。与小游戏旧 `36a29…` 逐项比较通过：22 种几何、19,624 个坐标、1,408 组墙、316 个局面、1,250 份完整有序领土结果、20 局 v1/v2 对局、101 次攻击、94 次清除和 20 个终局；包括合法动作、完整状态与历史字节、异常恢复和缓存隔离。

```powershell
node --unhandled-rejections=strict 'docs/verification/parallel-performance-20261022-r2/minigame-core/verify.mjs' --verify --minigame-root 'C:/Users/zcz/.codex/worktrees/wechat-minigame/line game'
```

本轮合并后的源字节还与 Web 边界测试绑定的 `b97a09…` 完全相同，因此可复用 `../engine/edgecases.json` 对重复轮廓、路径顺序和诊断覆盖的证据；小游戏自己的基线差分单独保留在此目录的 `equivalence.json`。

本阶段没有运行小游戏构建、编译程序回归或真机验收。上一轮的构建与 53 通过 / 3 项基线既有失败记录绑定旧 `36a29…`，不能作为本轮新产物的验收。本阶段也没有新增小游戏计时、上传或部署声明；主控后续构建整合应记录独立收据。
