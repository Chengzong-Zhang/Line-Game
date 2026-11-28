# Candidate browser v2 static implementation

Status: newly written files only. No syntax execution, preparation, server, browser measurement or audit has run. The existing candidate runtime, rollout, models, AIWorker and 133-check receipt were not edited. Actual execution requires the parent's resource handoff after the unchanged 32-game gate passes.

New files:

- `web/tools/experiments/heuristic-candidate-browser-host-v2.mjs`: package/gate validation, immutable freeze, detached hidden host launch, separate deadline guard, original-budget persistence, per-request evidence endpoints and cleanup receipts.
- `web/tools/experiments/HeuristicCandidateBrowserRuntimeV2.mjs`: isolated URL adapter preserving ordinary Medium exports, exact candidate asset validation and candidate-only delegation.
- `web/tools/experiments/heuristic-candidate-browser-v2.html` and `.mjs`: a single start control for the original resident 24+4 and new-Worker 12 requests, full-result timing, first-attempt-only recording and native candidate validation.
- `web/tools/experiments/audit-heuristic-candidate-browser-v2.mjs`: independent frozen-native replay and provenance/coverage/timing audit; it imports no AI policy, shim or browser harness.

Preparation rejects a non-PASS original 32-game screen, a fixture audit, a mismatched real package, any source drift, or a runtime proof not bound by the arena protocol. It reuses the existing 12 size-15 fixture states at turns 32/96/128. The two copies of the ordinary runtime share one isolated URL topology through the shim; the AIWorker bytes remain exact.

Following an explicit resource handoff, first perform one syntax pass over the four new `.mjs` files. Preparation then uses a fresh local artifact directory:

```powershell
node web/tools/experiments/heuristic-candidate-browser-host-v2.mjs prepare --root <fresh-browser-root> --arena <completed-arena-root> --audit <native-32-game-audit.json> --candidate-output local_artifacts/multiplayer-20261023/heuristic-numerics-scope300-v2-r1 --runtime-verification docs/verification/multiplayer-20261022/heuristic-runtime-v2-real-r1.json
```

Launch only in the assigned browser window:

```powershell
node web/tools/experiments/heuristic-candidate-browser-host-v2.mjs launch --root <fresh-browser-root> --port 8786 --seconds 300
```

The launcher returns the loopback URL and exact host/guard PIDs. It writes the original absolute deadline before launching; a second launch cannot replace that file. The host and guard use detached hidden processes. Open the returned URL, click the single start control once, and retain all first attempts. Each completed or failed request is saved before another request is scheduled. An error stops the pool, preserves its partial units and never manufactures a move or retries a slow slot. Final submission terminates the host automatically; `STOP` is an explicit early stop mechanism:

```powershell
Set-Content -LiteralPath '<fresh-browser-root>/STOP' -Value 'Explicit browser stop.'
```

Before returning the compute slot, confirm `host-exit.json` and `guard-exit.json`, their exit/termination fields, and absence of the exact recorded host/guard PIDs. Browser Workers are terminated before any accepted batch receipt. Pagehide also terminates its current Worker. The original deadline governs the host and page; startup, replay, save or scheduling failure remains a failed/incomplete attempt.

Run the independent audit in the next explicitly assigned bounded replay window, using a fresh compact output:

```powershell
node web/tools/experiments/audit-heuristic-candidate-browser-v2.mjs <fresh-browser-root> docs/verification/multiplayer-20261022/heuristic-candidate-browser-v2-independent-r1.json
```

The audit reports first-attempt coverage, errors, p50/p95/max, count at or above one second, fallback-only and zero-comparison decisions, all-candidate native legality, identities, and original-deadline compliance. It retains source hashing/cache effects and the distinction between a new Worker and a cleared cache. It does not grant product admission, establish a universal subsecond bound, or equate the experimental route to application integration.
