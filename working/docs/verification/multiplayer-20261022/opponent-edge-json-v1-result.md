# Opponent edge JSON: finite screen passed, product unchanged

2026-10-23. The unique actual `opponent-edge-json-v1-r1` completed and is closed;
do not rerun it. It permits separate full-Hard validation, not product admission.

## Result and decision

All 29 correctness units and the fixed 24 enumeration pairs completed. Median
baseline/candidate ratio was **1.0803229624**, with paired median saving
**2.0789ms per enumeration**. The frozen >=1.05 overall gate and >=1.00 pooled
gate for each player count passed. This is not an 8% whole-move latency result.

| Players | Six-pair median ratio | Paired median saving, ms |
| --- | ---: | ---: |
| 3 | 1.155571 | 1.13235 |
| 4 | 1.001342 | 0.05715 |
| 5 | 1.042365 | 3.28785 |
| 6 | 1.080323 | 7.31865 |

All eight cells are retained, including three negative cells:

| State | Three-pair median ratio | Paired median saving, ms |
| --- | ---: | ---: |
| p3, turn96 | 0.980384 | -0.1726 |
| p3, turn128 | 1.231471 | 2.3635 |
| p4, turn96 | 1.005141 | 0.2350 |
| p4, turn128 | 0.997544 | -0.1207 |
| p5, turn96 | 0.982632 | -2.3494 |
| p5, turn128 | 1.102097 | 8.9251 |
| p6, turn96 | 1.039049 | 6.2925 |
| p6, turn128 | 1.081748 | 7.4409 |

Each cell has only three pairs. The 4-player pooled result is effectively
neutral; no claim of consistent per-state or per-player practical improvement
follows. AB/BA orders were globally balanced 12/12. Correctness preceded timing;
there was no external warmup or repeat. JIT, scheduling and order effects are not
separately identified. The original gate is recorded as passed, without turning
it into a stronger product or strength qualification.

Independent record audit found 9/24 negative individual pairs. Order-stratified
median ratios are 1.096423 (baseline first) and 1.060398 (candidate first).
These are descriptive small-sample summaries, not an order-adjusted causal claim.

## Mechanism and correctness boundary

Only isolated copies of Engine/Search changed. Within one candidate enumeration,
the helper retains opponent edge contents and sorted JSON. Every reuse checks
actual native string-Set size and membership, not Set identity. Actor edges are
serialized each time. Attacks, custom hash/getEdges/Set behavior, nested hashes,
wrong context and content/player-order mismatch use the original path. A mismatch
disables reuse until the enumeration ends. Full grid/player/resignation bytes and
the complete Superko history test remain in the native hasher. The timed path has
no correctness trace. Budgets, candidate counts and response depths did not change.

The 29 units comprise 8 native V3 size15 states, 1 hash-format unit with 16 V2/V3
combinations, 15 synthetic callback/method/exception contracts, 4 custom-Set helper
contracts and 1 native probe with actual Superko rejection. Eight native units
compare 652 ordered candidates, all 10,432 feature scalars and complete hash
strings. The native units record 526 cache hits. Custom synthetic evaluation is
a contract test, not a game or native rule-execution result. Full strings were
compared in memory; raw rows retain per-hash SHA256 and complete candidates/features.

This does not cover every possible JavaScript hook. In particular, the candidate
prepares edge JSON before the native grid scan. The original hasher reads edges
after that scan; side effects from a custom `grid.get` or custom hash-order cell
object are not tested. The current native-Map Hard path can be separately checked,
but blanket public-hook compatibility or product adoption is not established.

## Execution and source evidence

The first parent invocation rejected the then-changed checker before dispatch:
0 run directory, 0 controlled Node, 0 correctness unit, 0 pair. Its original
wrapper `4c51fe9e…` remains unchanged. Exact reconstruction of reviewed checker
`39df78fd…` confirms the final `30fe6166…` adds permanent-disable assertions,
the exact 29-unit assertion and its report field. This was not a constant-format
only difference. The final checker was independently re-read. A separate bound
wrapper `37eff5c7…` changed only that checker binding; no deadline or gate changed.
See `opponent-edge-json-v1-preflight-rejection.json` for the preserved rejection.

The bound parent then dispatched the candidate for the first and only time.
Internal time was 7416.5086ms; parent closure 8141.3504ms, exit0, reaped, no timeout.
Current source/evidence hashes and all ten generated modules matched before/after.
The 20s internal limit, 23s execution cutoff and 25s total acceptance condition
held for this run. The wrapper's synchronous filesystem operations are not a
separate preemptible deadline mechanism; this does not qualify long-job recovery.

- Protocol: `opponent-edge-json-v1-protocol.md`, ed0e1c095de83e207cbc6bc808186a95564fa122daf226fd40826f7c5cebe920.
- Patch: `web/tools/experiments/opponent-edge-json-v1-patch.mjs`, 6255458e9405d75497fae0e02057c92eb9514805f16a45d8f834d2de4aa93e2d.
- Checker: `web/tools/experiments/screen-opponent-edge-json-v1.mjs`, 30fe6166073e95b6ee14debae5c9ae7fe11d399182419fac797f16e9f53b0045.
- Summary: `opponent-edge-json-v1-r1.json`, 0cdac3e1563d20a05787195d3b64caea361770e5ff42a88b18ba70e1c2bc0658.
- Outer: `opponent-edge-json-v1-r1-outer.json`, 5e062059712d81aa3086ee86a523a4a7e1c50c9cb0b6a72ab2568db373aab448.
- Independent audit: `opponent-edge-json-v1-r1-audit.json`, f9763a22f4d134e5dd39c3e1afba21996999a790dbf89cb4fe988b3b26de0e15.
- Audit source: `web/tools/experiments/audit-opponent-edge-json-v1-r1.mjs`, d76f45f14aad696aa2f3086e7e8aa2e349e54181904b08dace622265a3aa16e8.
- Actual command: PowerShell call operator on `web/tools/experiments/run-opponent-edge-json-v1-bound.ps1`.
- Generated modules, completed-unit journal and logs remain under
  `local_artifacts/multiplayer-20261023/opponent-edge-json-v1-r1/`.

The audit recomputed all 54 journal rows (29 units, one phase marker, 24 pairs),
803 correctness hash digests, 784 correctness candidates and 1,956 timed
candidates/31,296 timed feature values per side. It regenerated only module text
and matched all ten files; it did not import game modules or rerun enumeration.

## Remaining qualification

Before product integration, a separate finite full-Hard protocol must bind the
current v7 dependencies, preserve original budgets/candidate/depth settings, check
V2/V3 legal output and source isolation, and report complete root comparisons
alongside time. This screen does not solve the old large-board zero-comparison
problem. Do not repeat these 24 pairs or claim a universal speedup from them.

Static next-step guidance, not a frozen execution protocol: use the current
10-module HardRuntime closure (HardRuntime, HardRollout, HardFallback, HardValue,
MultiplayerSearch, MultiplayerNativeGeometry, GameEngine, AIEngine,
ThreePlayerSearchAI, ThreePlayerAI), with AIStateProtocol for fixture recovery and
the actual current policy JSON. Only isolated Engine/Search copies receive this
candidate; bind every other dependency to v7. Current native private engines
copy Maps/Sets and construct native hash-order cell Maps; existing deadline
wrappers modify `_evaluateMove` or `_keyToIdx.get`, not `grid.get` or cell Maps.
This supports evaluating the current Hard path without claiming arbitrary-hook
compatibility. Retain 650ms, horizons[12,24], threshold.02, every legal root and
the v7 terminal-win behavior. The public bundle builder writes product files;
do not use it for an isolated experiment. No full-Hard protocol is frozen yet.

Data: no new trajectories. Training: zero updates. Performance: finite enumeration
screen only. Strength: zero new games, Ultimate still unqualified. Browser: not
run. Release: v7 bundle/tag/source unchanged; no push or deployment.
