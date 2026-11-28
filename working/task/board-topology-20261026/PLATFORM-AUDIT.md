# 拓扑棋盘平台审计（微信小游戏）

日期：2026-10-27（Asia/Shanghai）。范围：只读定位；未修改微信工作树、未运行构建、未上传或发布。

## 实际工作树

- 主树中的 `wechat/project` 是 junction，目标为
  `C:/Users/zcz/.codex/worktrees/wechat-minigame/line game/wechat`。
- 所属独立 checkout 的分支为 `codex/wechat-minigame`，读取时 HEAD 为
  `e073a2970fab7692569f1fb6de795d856a95720b`；它有自己的大量未提交改动，
  不会随主树的拓扑改动自动同步。

## 已核实的构建链

- 项目根为 `wechat/minigame/`，`project.config.json` 的 `miniprogramRoot` 是
  `dist/`。
- `package.json` 的本地验证入口为 `npm run build`、`npm test`，两者都会使用
  `tools/build.mjs`；该构建将 `src/game.js` 和 `src/workers/index.js` 打包为原生
  小游戏运行时。
- `src/core.js` 直接导入该 checkout 中现有 Web 的 `GameEngine`、AI、回放、
  本地存档和起点模块；`src/worker-runtime.js` 也只恢复旧的 settings/actions
  规则状态。当前构建 manifest 标记 `rulesVersion: territory-v3`。

## 拓扑功能缺口

在 `src/`、`tools/` 与 `tests/` 的定向搜索中，未发现
`BoardDefinition`、`BoardCompiler`、`TopologyGameEngine`、`TopologyStateCodec`、
`BoardView`、`SurfaceTerritory`、`boardHash`、`isTopologyBoard` 或 `surface-v1`
的实现或依赖。仅有的 `topology_gnn` 是历史模型名称，不能作为拓扑棋盘支持的证据。

`wechat/integration/latest-web-20261021/manifest.json` 明确是旧的捕获式 Web
handoff，而非会自动反映当前主树的源清单。因此，当前小游戏候选不包含本任务的
拓扑模块，不能声称已同步、已构建、已在开发者工具运行或已在真机验收。

### 不能以 capability 文案代替同步

这不是只缺一个能力标签：小游戏自己的 `src/state.js` 只接受
`territory-v2`／`territory-v3` 及 `triangle`／`hexagon`，并总是以旧
`GameEngine` 恢复 action；`src/session.js` 的新局、存档、回放和 Worker 请求也只
传递这些 legacy settings/actions。`src/board.js` 进一步将 Canvas 几何、命中、边和
领土显示固定为二维格点。因此，即使在 UI 中加上“当前不支持拓扑”的提示，也只能
避免误导，不能构成本任务的 T35 适配；反过来，悄悄删除该提示而不替换这些入口会把
拓扑输入错误地解释为旧棋盘。

最小的真实 source-sync 边界至少包括：

1. 将已冻结的 Web 拓扑定义／规范哈希、编译、路径、离散计分、状态编码及
   `TopologyGameEngine` 纳入小游戏的主线程和 `src/workers/index.js` 构建图；仅同步
   `GameEngine.js` 不足以带入它的动态拓扑依赖。
2. 将 `src/state.js`／`src/session.js` 的 setting 与 action 契约扩展为
   `surface-v1`、`boardDefinition`、`boardHash` 和 canonical `vertexId`，并保留旧谱的
   legacy 分支。
3. 为 `src/board.js` 增加图册投影、规范顶点命中、接缝分段线和离散领土的原生 Canvas
   路径；现有二维 `hitPoint` 不能安全产生 topology action。
4. 为主线程、Worker、存档与恢复新增小程序专属回归，之后才允许候选构建和设备验收。

## T35 的后续准入顺序

1. 在独立微信 checkout 中显式同步并纳入拓扑定义、规则、状态编码、动态依赖与
   Worker；同时适配原生 Canvas 的编辑、投影、命中和跨缝路径显示。
2. 为小游戏的拓扑设置、序列化、Worker 与渲染建立专属回归，并把实际输入写入构建
   manifest/依赖检查。
3. 在冻结候选上运行该 checkout 的 `npm run build` 与 `npm test`。
4. 再以微信开发者工具和真机分别完成完整对局、保存恢复、前后台及 Worker 行为验收。

上述步骤均未在本次审计中执行；构建通过、开发者工具通过、真机通过、上传、体验版与
公开发布应继续作为彼此独立的证据层。

## 候选冻结后的本地验收命令（不含上传）

只有第 1 步完成、并且独立微信 checkout 的构建输入已实际包含拓扑模块后，才可在该
checkout 的 `wechat/minigame/` 目录依次运行：

```powershell
npm test
npm run build
npm run test:offline
```

这些命令只提供小游戏单元／打包／离线静态层证据，仍不表示微信开发者工具或真机通过。
随后在开发者工具中应至少核对：自定义局进入、圆柱／莫比乌斯接缝点选、保存恢复、前后台
Worker 终止后的恢复；最后用真机重复完整对局。上述 UI 步骤均不应触发上传；上传、体验版
和发布另需明确授权。本轮候选缺少拓扑输入，故故意没有运行这些旧候选命令来冒充 T35 通过。
