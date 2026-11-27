# Isolated Hard heuristic + completed-comparison experiment

Status: `STATIC_DESIGN_ONLY / WAIT_TEACHER_V2_QUALIFICATION`. No candidate generated, search/arena/CPU experiment run, production edit, or strength claim accompanies this design.

## Decision and exact scope

`web/tools/multiplayer-heuristic-value-v2.mjs` can be reused directly in an isolated online Hard candidate. It has no Node, DOM, engine, model or territory dependency and accepts already-computed `multiplayerMetrics`. Its output is an explicit nonterminal heuristic preference, not native area or calibrated winning probability. Natural terminal states must still use the existing canonical area scorer, tied-winner shares and native area margin.

This is a new algorithm: both the nonterminal objective and publication policy change. It must not be presented as equivalent pruning or strength-preserving acceleration. Qualification of the offline teacher is a prerequisite to trying this candidate, not proof of its online 650 ms strength.

The candidate is native-board 3–6 player Hard only. Keep baseline production `MultiplayerRollout.js`, all production routes, Medium, Easy, Ultimate and 2-player logic untouched. In a new isolated snapshot, construct candidate Hard using the same `createMediumRuntime(engine)`, `basePolicy: medium.policySpec`, `responsePolicies: [medium.policySpec]`, `fallbackPolicy: medium.ai`, `timeMs: 650`, `rolloutPlies: [12,24]`, minimum improvement 0.02, full legal placements plus existing PASS, node budget and root-ranking reuse. Keep root sort/tie order byte-identical; add no width cap, short horizon, extra opponent policy or new root prior.

## Minimal candidate patch design

Freeze the current Rollout as the oracle, then generate a separate `MultiplayerHardHeuristicRollout.generated.mjs` with only these semantic differences:

1. Import an adjacent, hash-pinned verbatim copy of `evaluateNonterminalTeacher`.
2. At the beginning of `leaf()`, before any call to `canonicalAreas()`, handle `!engine.gameOver`:

```js
check();
const alive = engine.activePlayers.filter(p => !engine.resignedPlayers.has(p));
const metrics = multiplayerMetrics(engine);
check();
const evaluated = evaluateNonterminalTeacher(metrics, player, alive,
  engine.validPositions.length, {
    nodeWeight: 15 / 43,
    coverageWeight: 8 / 43,
    reachWeight: 20 / 43,
    valueTemperature: 0.12,
  });
check();
stats.evaluatedLeaves++;
stats.heuristicLeaves++;
return {
  value: evaluated.heuristicValue,
  margin: evaluated.heuristicMargin,
  terminal: false,
};
```

3. Leave the original canonical area call/cache, periodic deadline checks, restored lookup method, winning shares, native area margin and terminal counters unchanged in the terminal branch. Never substitute heuristic values for an interrupted terminal computation.
4. In the isolated Hard factory, set `publishCompletedComparisons: true`. Reuse the existing complete-response-prefix cache, incumbent comparison, improvement threshold and partial-root discard behavior. Do not publish a leaf computed after deadline or an incomplete continuation.
5. Correct candidate-only diagnostics: algorithm `selfish-policy-rollout-heuristic-v2-natural-terminal-area`, explicit `nonterminalEvaluation: "multiplayer-heuristic-value-v2"`, `terminalEvaluation: "native-territory-v2"`, fixed weights, `heuristicLeaves`, and the immutable helper hash. Existing `canonicalScoreCalls` then counts only actual terminal scoring. `score`/`margin` remain internal ordering fields with an explicitly mixed heuristic/native contract; never label a nonterminal margin as area.

The helper defaults happen to match teacher v2, but freeze the four values explicitly rather than inheriting the Rollout's old `coverageWeight: 0.3` / `reachWeight: 0.05` fields. Those old fields belong to the old area-plus-graph leaf and must not accidentally override the teacher's new weights.

### Candidate order caveat

The existing anytime mode preserves the `roots` array sort but evaluates the phase-entry incumbent first, then visits remaining roots in original order. With 4–6 players and the first horizon, fallback is normally the first linear root; with 3-player v4 fallback, or later horizons after an improvement, the anchor can differ from `roots[0]`. Therefore enabling existing anytime does change execution order relative to old full sweeps, even though legal-root membership and root sort are unchanged. This must be stated in the comparison contract.

If “keep candidate order” means exact chronological leaf execution too, do not silently activate incumbent-first. A separately reviewed scheduler would visit every root in original order, buffer completed values until the anchor is encountered, and only then publish comparisons. That would be an additional algorithm change beyond simply enabling the existing anytime mode. The initial proposal reuses existing anytime and preserves root ordering, with its anchor rule disclosed.

## What this can and cannot fix

It removes the expensive canonical territory computation at nonterminal leaves and permits a fully evaluated improvement to survive an unfinished root sweep. It does not make legal continuation generation free. In particular, 3-player Hard uses the real v4 fallback, which may itself consume the deadline before a new rollout starts; the fallback, root preparation and transition costs remain in the 650 ms measurement. `multiplayerMetrics` is synchronous, so checks before/after it do not establish a worst-case one-second guarantee. No synthetic territory estimate may be reported as a final winner.

## Reusable fixed arena and recovery path

Use a new, explicitly named copy of `web/tools/multiplayer-data-evaluate-v2.mjs`, reusing its per-step sealed immutable writes, checkpoint, completed-game hashes, incomplete-write isolation, lease, frozen assets and native match transitions. Do not edit or repurpose old run roots. The original script cannot directly evaluate this proposal because it hard-codes a single runtime, synthesizes model IDs from tier names and requests topN 1.

Necessary isolated-runner adaptations:

- Explicit actor registry: `baseline-hard` loads original frozen Hard; `candidate-hard` uses the separate candidate Rollout factory; `medium` loads unchanged frozen Medium. Each has its own immutable algorithm identity and model/source hashes. Never relabel a candidate as `multiplayer-hard-v1` while concealing the differing implementation.
- Request topN 5 for both Hard variants, verify every candidate against a separate native state, and apply only the first. Record requested/returned counts, all returned moves, chosen move, complete search diagnostics and source state hashes. The old topN 1 runner is not evidence for the real topN 5 UI path.
- Freeze both baseline/candidate sources and helper, actor registry, assets, config and qualification receipt into the run identity. Asset fetches must stay inside the sealed frozen whitelist. No production import may leak into the frozen arena.
- A paired development schedule can reuse the old size-5, 3–6 player first/last-seat pattern: original Hard vs Medium, candidate Hard vs Medium, candidate Hard vs original Hard. This would be 24 games, but is only a proposed small screen, not a fixed authorized run or all-seat proof. Fix all match IDs and opening states before running; do not change opponents/seats after seeing outcomes. Later sizes/states require a separate schedule.
- Preserve the old max-step truncation rule: an unfinished game has `outcome: null` and no strength score. Require all paired units to complete for a comparison gate; never compare means after dropping different truncated games per variant.
- Aggregate by board size, player count and seat, including native terminal shares, selected-evaluation type, fallback rate, completed-root-comparison count, accepted improvements, root/fallback time and p50/p95/max/over-1s. Fewer fallbacks alone is not a strength result.

Reuse `multiplayer-data-evaluate-launch.mjs`'s detached `windowsHide: true` launch pattern and `supervise-three-player-job.mjs` (immutable command/identity, original absolute wall deadline, segment timeout, bounded restarts/no-progress exits, exit receipts and duplicate exclusion). The new launcher must require the actual reviewed teacher-v2 qualification receipt/hash; the old launcher's hard-coded `PASS-RUNTIME-PILOT-REPLAY` prerequisite is a different gate and cannot be used as a substitute.

Per-step recovery is required before any long run:

1. Fork the existing fixture recovery checks from `multiplayer-data-evaluate-verify.mjs` for the new worker/actor registry/topN 5 configuration. Verify deliberate abnormal exit, committed step/game parity, no rerun of committed units, temporary-write quarantine, duplicate exclusion, PAUSE/STOP and corruption refusal. Add a crash point after the immutable step write but before checkpoint update; the recovered orphan must match its task, ordinal, actor, predecessor state hash and independently replayed successor state.
2. Resume the same `supervised-job.json` and validated checkpoint through `supervise-three-player-job.mjs --job <absolute-path>`; never reset or expand the saved wall deadline. A partial in-flight thought has no committed result and may be recomputed; an already committed action/game must not be recomputed.
3. PAUSE/STOP files remain in the new run root. The existing `recover-supervised-job-at-login.ps1 -JobPath <absolute-path>` can recover a configured existing job within its original deadline; it does not install a login task automatically. Any needed login registration belongs to the launch setup, not this static design.
4. Adapt `multiplayer-data-evaluate-audit.mjs` to the explicit registry and paired tasks. Replay each action and compare every saved successor state, then recompute final native territory/winning shares. Store recovery, execution, native replay and strength-gate status separately.

Do not use `multiplayer-data-supervisor-recover.mjs` as a generic resume command: that file is a one-off migration for an old signal/null-exit bug and requires that exact prior FATAL evidence.

## Ordered readiness gates — none executed here

1. Teacher-v2 qualification receipt reviewed and hashed; then freeze the isolated candidate/config.
2. Bounded correctness checks: direct helper parity, no canonical scoring for nonterminal leaves, canonical terminal parity/ties/resignations, source-state isolation and deadline exceptions, full legal root identity/order, unchanged fallback, completed-prefix-only publication, and valid topN 5. The existing anytime isolation and phase-incumbent regressions supply reusable cases, not an automatic new-candidate PASS.
3. Fixed same-input latency comparison at the unchanged 650 ms budget, recording actual search progress. No match simulation yet.
4. Recovery interruption tests pass on the exact new runner; then separately authorize/launch the frozen development arena under supervision.
5. Independent native replay and paired strength analysis. Only then consider further size/seat tests or product integration.

## Source identities read for this design

| Source | SHA-256 |
| --- | --- |
| MultiplayerRollout.js | 645356436f1900c69837e867e702ee63c5ff04a8494d3069faa9508b4202d805 |
| MultiplayerRuntime.js | f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914 |
| MultiplayerSearch.js | 90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5 |
| multiplayer-heuristic-value-v2.mjs | 53f1f6f6d515538d73e31393e814b7b2e02c0fde8093d30142c1aaa1222247fb |
| multiplayer-data-evaluate-v2.mjs | 42af8822be15f538b9b22300dd60779bf69a036aee4aeece67bd1b07aaa1922e |
| multiplayer-data-evaluate-verify.mjs | 2270e67aa8916c92621268bcf587e95b73e4261e9586836295860eacec7a7458 |
| multiplayer-data-evaluate-audit.mjs | 47fe272554820b0dbbc69f8c80b075e0796b7c2c91961ea503574d295f934ccc |
| supervise-three-player-job.mjs | c0101c8c7e3276a3dca180ccf35073a6608f9afc6438092b9a40176307fe4389 |

These hashes identify inspected source only. They are not a run manifest or claim that teacher qualification, candidate correctness, recovery, arena or browser acceptance has passed.
