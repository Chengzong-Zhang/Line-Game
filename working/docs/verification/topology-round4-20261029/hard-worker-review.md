# Hard Worker 本地构建与验证

2026-10-29。使用本地 `esbuild` 0.25.12 和构建脚本，替换前 bundle 的 SHA-256 为 `64ba43fb7f2fe8e00dd65fef670b7a049c17d8a185b326f62776afe79eeef790`；最终构建结果 SHA-256 为 `7c375d1fe709539e6ce7a3902957e7dabbc090d24fe168521e24f20f39379dea`，483,829 字节、30 个输入模块。入口 URL 缓存版本 `20261029-topology-round4c`。构建与三个机器可读收据保存在 `working/local_artifacts/topology-round4-20261029/`；构建器的原始状态为 `BUILT_NOT_VERIFIED`，各独立测试的结论如下。

```text
node web/web前端/tests/verify-multiplayer-hard-application-bundle.mjs working/local_artifacts/topology-round4-20261029/hard-worker-final working/local_artifacts/topology-round4-20261029/hard-final-application.json
node web/web前端/tests/verify-territory-v3-hard-worker.mjs working/local_artifacts/topology-round4-20261029/hard-worker-final working/local_artifacts/topology-round4-20261029/hard-final-territory.json
node web/web前端/tests/verify-multiplayer-hard-rules-bundle-v1.mjs working/local_artifacts/topology-round4-20261029/hard-worker-final working/local_artifacts/topology-round4-20261029/hard-final-rules.json
```

三项均通过：应用包契约 20 组、v3 源码与入口路由、v2/v3 规则共 40 组及 18 次非零请求；独立复核 52 项构建输入和证据哈希均与当前文件一致。测试使用 Node 的受控 Worker 和文件资源，不是浏览器、平台设备、棋力或性能验收；源码/证据依赖若在构建后变化，须重新核对收据和必要时重建。
