# Hard-anchored model ordering: browser and large-board check

Status: static implementation only. Five new files have been derived and reviewed as source text; no syntax check, preparation command, service, browser, model call or native replay has run. Execution requires the v3 32-game development gate to pass, its independent native audit to match, all arena workers to exit, and the parent to hand over the resource window.

Execution withheld after the v3 result: the independent native audit passed 32 natural terminal games and 2,274 legal actions, but the unchanged development gate failed. Hard versus Medium scored 5.5/8; this candidate versus Medium scored 4.5/8 and therefore failed the required no-worse-than-Hard comparison. Candidate versus Hard scored 4/8. The parent reports that the evaluated calls were below one second and had no zero-comparison decisions; these timing/work observations do not repair the failed strength criterion. No browser/server/preparation is authorized for this candidate. Keep these static files and prior evidence unchanged while awaiting the separate connectivity-reuse potential diagnostic; do not retune the GNN, retrain or repeat the 32-game screen under this plan.

This reuses the existing fixed 40-request browser workflow. There is no separate Node large-board benchmark, new game pool, training run, repeated best-attempt selection or production integration.

## Reused coverage and interpretation

The fixed fixture file is `local_artifacts/multiplayer-20261022/latency/fixtures.json`, SHA-256 `9cd6abefc205abc09f28e30a3797642d0b12cca70632e77786173618606c142e`. Preparation and independent audit pin those exact bytes. Its 12 size-15 states are 3–6 players at turns 32, 96 and 128; native history counts are 33, 97 and 129. The triangular board has 120 indexed points and the hexagonal boards have 631. These metadata describe coverage, not proof of worst-case topology or territory complexity.

| Mode | Opening states | Existing complex states | Native terminal-threat continuations | Total |
| --- | --- | --- | --- | ---: |
| Resident Worker | 3–6 players, sizes 5/9/15: 12 | 3–6 players, size 15, turns 32/96/128: 12 | 3–6 players, size 15: 4 | 28 |
| New Worker per request | 3–6 players, size 15: 4 | 3–6 players, size 15, turn 128: 4 | Same construction: 4 | 12 |

The resident schedule remains 24+4 requests; each batch starts a new Worker and reuses it within that batch. Thus the label is a batch mode, not a claim that every resident request excludes initialization. Each request retains whether it actually created a Worker. New Worker does not imply a cleared browser/network cache; source hashing precedes the measurement.

There are 24 requests for 4–6 players on size 15, including 12 appearances of the original complex states and six terminal-threat continuations. All use topN 5. The runtime keeps its verified shared 650 ms budget and horizons 12/24.

Every successful request must preserve identity and return one to five distinct moves that all replay legally in the frozen native engine. Every first result or error is saved before scheduling the next request. A failed request stops the pool without retry, fabricated PASS or model substitution.

## Minimal new-file differences

| New file in `web/tools/experiments/` | Derived from frozen old file | Necessary differences |
| --- | --- | --- |
| `hard-anchor-gnn-order-browser-host-v1.mjs` | `heuristic-candidate-browser-host-v2.mjs` | v3 arena/audit, new 127-check runtime proof, new browser schemas/paths, 12/24 contract, exact existing fixture hash |
| `HardAnchorGnnOrderBrowserRuntimeV1.mjs` | `HeuristicCandidateBrowserRuntimeV2.mjs` | New algorithm/model ID, `loadHardAnchorGnnOrderRuntime`, no obsolete variant argument |
| `hard-anchor-gnn-order-browser-v1.mjs` | `heuristic-candidate-browser-v2.mjs` | New identity and evidence names; caller dispatch/result timestamps, whole-request timeout and visibility handling |
| `hard-anchor-gnn-order-browser-v1.html` | `heuristic-candidate-browser-v2.html` | New module path and candidate label; explicit search-progress caveat |
| `audit-hard-anchor-gnn-order-browser-v1.mjs` | `audit-heuristic-candidate-browser-v2.mjs` | New identities, matching timer checks, per-request search progress and separate large-board search status |

The model weights, Hard runtime, GNN ordering runtime and all arena-bound sources remain unchanged. The ordinary `AIWorker.js` is copied byte-for-byte to the isolated URL. Only its existing relative runtime import resolves to the new browser shim. The shim's `../tools/experiments/` import resolves from `/isolated/web/web前端/` to `/isolated/web/tools/experiments/`.

Preparation uses the passed arena's frozen import closure and model package. It requires the exact real runtime receipt `hard-anchor-gnn-order-runtime-v1-real-r1.json`, 127 checks, matching runtime source hashes, and that receipt's hash already bound by the arena. It checks the unchanged `four-tier-development-screen-v2` criterion against 32 natural terminal games with no truncation. Passing these prerequisites does not grant product admission.

The old browser source hashes remain:

| Old file | SHA-256 |
| --- | --- |
| Host | `642b0d8ec95debac4d8c0baf9348ce4a4f44df067bda0b4f98ae3cd5c8c43687` |
| Shim | `a043e2e91d6c7da26b878e0fb991ac8a1a8e891f83e0ccca680662fdb0b3664a` |
| Harness | `2a5e05e505de9867c3b015562563905e4ba7ea53b60081d3d01e12b3e29b08ed` |
| HTML | `c4d47f2f61315c58c239769e5a87c3639606929a6542fec7058511a062e769a0` |
| Auditor | `6e1c0c4f0601a52735c43af70069ae9cef6a03f04a96f24c4d3e0817d903e1ce` |

## Caller timing review

The timer starts before Worker construction, or before COMPUTE if a Worker is reused. `AIWorker.js` restores state and loads the runtime before READY, then computes and sends RESULT. READY never resets the harness timer. The end timestamp is captured after the complete RESULT is received, cloned and identity-validated. This includes module/model loading, state reconstruction, synchronous inference/search and message transport.

The new harness also records the time immediately before `postMessage(COMPUTE)` and the RESULT handler's arrival time. This permits comparison of initialization/dispatch, READY and final result without replacing total caller time by the runtime's narrower search time. Native candidate replay, durable saving, application move execution and drawing are outside the per-request elapsed metric; replay and saving are still inside the overall allocation.

The old request timer started after Worker construction with a fresh 3000 ms allowance. The new timer uses the remaining portion of the original request allowance and refuses a RESULT arriving at or after that deadline even if event scheduling delays the timeout callback. A hidden-page event during a request records an error and terminates the Worker. Start/end visibility alone would not detect a hidden-then-visible interval; the new audit checks the recorded per-request events too.

## Bounded execution after resource handoff

Use one fresh browser output directory and one 300-second total allocation. Capture its absolute outer deadline before the syntax/preparation/launch sequence. Run each of the four new `.mjs` syntax checks once. Preparation does not run a model, but its time still belongs to that allocation. Pass the remaining whole seconds to launch, so the launcher's immutable budget cannot extend the original 300-second window. Stop if less than its required 60 seconds remain. Keep the outer start/deadline in the execution receipt.

```powershell
node web/tools/experiments/hard-anchor-gnn-order-browser-host-v1.mjs prepare --root <fresh-browser-root> --arena <passed-v3-arena> --audit <passed-v3-native-audit.json> --candidate-output local_artifacts/multiplayer-20261023/heuristic-numerics-scope300-v2-r1 --runtime-verification docs/verification/multiplayer-20261022/hard-anchor-gnn-order-runtime-v1-real-r1.json
node web/tools/experiments/hard-anchor-gnn-order-browser-host-v1.mjs launch --root <fresh-browser-root> --port 8786 --seconds <remaining-original-whole-seconds>
```

The existing detached hidden host and independent deadline guard remain. The host binds loopback and serves only frozen paths, validates Host/Origin, persists unique begin/step/batch receipts, and refuses repeated first-attempt slots. It retains the original absolute deadline across any restart. The page admits no new request without at least the original 3000 ms allowance plus cleanup reserve. Each batch has at most 45 seconds. `STOP` remains the explicit stop mechanism.

Open the returned visible page and click its start control once. A timeout, invisible page, bad module, illegal result or incomplete pool is retained as failure. Do not retry, extend the budget, select a faster repeat or reinterpret an error as a successful fallback. A page/host crash may leave only durable partial steps; absent final receipts mean incomplete, not zero measured errors.

Before returning the slot, confirm all browser Workers terminated, the exact host/guard exit receipts and recorded PIDs, and absence of those processes. Preserve deadline overrun as an operational failure even if earlier rows were valid.

After host/guard termination, use a separate maximum 60-second native replay allocation. Bound the single auditor process externally, reserving time for exit-code/hash collection and cleanup; terminate it at the original deadline if needed. It imports only the frozen native engine/state helpers and does not load or execute an AI model.

```powershell
node web/tools/experiments/audit-hard-anchor-gnn-order-browser-v1.mjs <fresh-browser-root> docs/verification/multiplayer-20261022/hard-anchor-gnn-order-browser-v1-independent-r1.json
```

## Separate outcomes

1. **Coverage and legality:** exactly 40 first requests, all expected identities and frozen sources, all returned candidates legal, no errors, no missing final units, confirmed Worker/host cleanup. Incomplete or invalid evidence fails this outcome.
2. **Measured latency:** only a complete legality result can pass; every total caller elapsed value must be below 1000 ms. Report p50/p95/max and the count at or above 1000 ms separately for all, resident, new Worker and size-15 4–6-player requests. A result arriving below 3000 ms can still fail the one-second latency criterion.
3. **Search progress:** publish all 40 rows and the 24 large-multiplayer rows with original fallback completion, fallback duration, ordering attempted/completed/inference duration, root preparation, legal-root count, completed phases/comparisons and selected evaluation. Report fallback-only and zero-comparison counts even if latency passes. If all measured large-board calls have zero comparisons, the report explicitly says `NO_COMPLETED_ROOT_COMPARISONS`.
4. **Strength and product status:** remain unestablished by this measurement. A zero-comparison call gives no evidence of maintaining search strength; even nonzero comparisons do not prove equal strength or a useful large-board difficulty gradient. The size-5 development gate, bounded browser response, large-board strength and product integration remain distinct.

All four candidate flags remain `teacherQualified:false`, `strengthVerified:false`, `productionPromoted:false`, `candidateOnly:true`. The fixed pool does not prove one-second response on every possible state/device, worst-case topology coverage, screen rendering latency or a mature Ultimate model.
