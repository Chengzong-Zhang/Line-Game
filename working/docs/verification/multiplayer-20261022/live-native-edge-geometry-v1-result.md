# Live native geometry: correctness passed, investment gate rejected

Date: 2026-10-23. Candidate `live-native-edge-geometry-v1` remains experimental.
**Do not integrate it, repeat the same screen, or admit only the favorable
player/cache subsets.** No application source, model or search budget changed.

The actual finite screen completed all 27 correctness groups and all 24 paired
full submissions. The overall paired median saving was **13.01645 ms**, with
median baseline/candidate ratio **1.207755**. However, the three-player cold
cache cell regressed by **2.0789 ms** at its median (ratio **0.894830**). The
predeclared conjunction required every player/cache cell to be non-regressing,
so the original result is **REJECTED_BY_PREDECLARED_LIVE_GEOMETRY_GATE**.

## Fixed observations

Each cell has exactly three independent-instance pairs. Ratios are native total
time divided by candidate total time; savings are native minus candidate.
Cold includes installation and first geometry use. Warm primes both engines'
root helpers equally outside the paired interval. These labels do not mean an
OS, JIT, browser, or Worker cold start.

| Players | Geometry cache | Median ratio | Median saving (ms) |
| --- | --- | ---: | ---: |
| 3 | Cold | 0.894830 | -2.0789 |
| 3 | Warm | 1.350007 | 4.4181 |
| 4 | Cold | 1.080456 | 11.8168 |
| 4 | Warm | 1.246432 | 38.8103 |
| 5 | Cold | 1.198682 | 12.8516 |
| 5 | Warm | 1.244822 | 16.4570 |
| 6 | Cold | 1.256517 | 25.0892 |
| 6 | Warm | 1.306173 | 28.6791 |

The overall thresholds of ratio >= 1.05 and saving >= 5 ms passed, but that does
not replace the eight individual non-regression requirements. In the failing
cell, individual savings were -6.5832, +5.5918, and -2.0789 ms; all are retained.
There is no statistical claim of a general slowdown or a root-cause conclusion
from these three samples. They are sufficient to reject this fixed investment
screen under its original decision rule.

Read-only component review does not identify an actionable new mechanism. The
three candidate installation times were 0.6888, 0.3705, and 0.2282 ms; removing
all of them arithmetically would still leave two negative pairs. The two losing
pairs had candidate-first order, while the winning pair had native-first order.
Probe costs varied, and cumulative cache counts do not time or attribute cache
compilation. There were no eviction/bypass/fallback events in these pairs. Do
not infer that installation, capacity, or any particular compiler behavior
caused the failure, or launch a parameter variant on that unsupported premise.

## Correctness and scope

The 27 grouped checks cover four native V3 size-15/turn-128 states, complete
ordered legal sets, full nonbatch submissions, real territory caches, invalid
and Superko moves, probe exception restoration, native commit exception parity,
snapshot isolation, geometry membership mutation, occupancy/edge/root changes,
retention limits, installation/uninstall, and prototype helper delegation.
Four size-5 cases use actual Controller methods and its actual query-tagged
engine class, with Node renderer mocks, custom starts, undo/replay replacement,
stale-result checks, renderer failure, and terminal territory/winner comparison.

Native `getLegalMoves`, `_hasValidMoves`, auto-skip control flow and full
snapshots were retained. Direct native `playMove` has no general exception
rollback; equal partial states after an injected exception are not atomicity.
Arbitrary prototype-chain replacement is outside the candidate contract.

The timed work is native `_evaluateMove` followed by native `playMove`, including
successor legal enumeration and the complete returned snapshot. Four real
native root territory caches were prepared in correctness, saved locally, and
hash-checked before reuse by the benefit stage. No model or search ran. Inputs
are native V3 replays of existing V2 action prefixes, not new V3 training data.
The fixed actions are enumeration-first actions, not AI-preferred moves.

This is a Node engineering screen, not browser paint timing, an application
integration, a strength evaluation, or a universal one-second response proof.
The current v6-defense application bundle and Ultimate admission remain unchanged.

## Execution and retained failure

- The first outer wrapper found two `node` applications and accidentally joined
  their paths into one executable name. It failed before starting any child:
  **0 syntax checks, 0 correctness groups, 0 performance pairs**. The original
  wrapper and `live-native-edge-geometry-v1-r1-outer.json` are retained unchanged.
- A separate v2 outer wrapper explicitly selects the first application and fixes
  only its compact console projection and schema label. Candidate, harness,
  manifest, fixtures, gates and budgets remain unchanged. A separate static
  addendum records this narrow difference. It is not a retry of measured games.
- `r2` is the sole actual execution: two syntax checks exit 0; correctness
  **12.868703 s / exit 0**; benefit **6.043214 s / exit 1**. Benefit exit 1 means
  the decision gate failed, not a crash or timeout. Outer work was **24.058899 s**
  before its final receipt write, inside the original 58-second limit.
- All owned processes were reaped, there were no timeouts or residuals, and
  source/input hashes remained unchanged. The unrelated old static server
  PID 41680 was neither stopped nor used as a test worker.

Exact executed entry (PowerShell 7, repository root):

```powershell
& 'web/tools/experiments/run-live-native-edge-geometry-v1-screen-v2.ps1' -ExpectedManifestSha256 'e1204d92da2c14b2ff60af582b39ffbe4ff0a339f30070025ef078c70946eef1' -RunName 'live-native-edge-geometry-v1-r2'
```

This is a record of the completed command, not an instruction to repeat it.
Both outer receipts also preserve source identities and exact child arguments.

## Evidence identities

| Artifact | SHA-256 |
| --- | --- |
| Candidate | `84365a670e19c543334eb0a69624b17fb97e91b31f148afd89be353da194d210` |
| Manifest | `e1204d92da2c14b2ff60af582b39ffbe4ff0a339f30070025ef078c70946eef1` |
| Correctness r2 | `2d7ec8132f16572605fa896b1b61ab2f02006467037020097c67ac62bf6798a1` |
| Benefit r2 | `4346e9d81de4ba09bb9167d3719a17ed9dc401f2a7a02c32c8648135f9148481` |
| Outer r2 | `5902bc40b800a49975c2436179101f6fa160173987df8349126a2222b799f20e` |
| Outer r1 (zero execution) | `c9bfda6d2306ce653e5a49bb1a2e85c15ff180876e5581a0943df09c5bcbd364` |
| Independent result audit | `863fe0c10c6566acfb060cbfbaef92ec77e53c466296d3f42fba520b9c782a5a` |

The independent read-only audit recomputed every paired component sum, ratio,
saving, order, cell median and gate decision. It verified the 15/24/29-entry
manifest/correctness/benefit source sets, all eight original raw inputs, four
prepared-root caches, 31 correctness journal lines (27 cases plus four progress
records), and all 24 benefit journal lines. No new game or timing sample was
generated by that audit. A worker termination code after DONE is separate from
the outer process's gate-failure exit code.

Raw roots, journals and logs remain under
`local_artifacts/multiplayer-20261023/live-native-edge-geometry-v1-r2`.
Compact evidence and experimental source are kept separately from shared
application changes. No push or deployment is authorized by this result.
The frozen harness and protocol each retain one extra trailing blank line.
Their bytes are preserved; staging checks waive only `blank-at-eof` while
checking every staged blob against its unfiltered working-file identity.
