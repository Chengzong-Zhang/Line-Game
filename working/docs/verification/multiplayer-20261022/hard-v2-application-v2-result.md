# Hard application bundle v2: geometry and lifecycle verification

The new application bundle passed its exact-source/native-semantic, routing,
session, fixed browser request and supplemental lifecycle checks. This is local
integration evidence. It does not establish preserved strength, every-device
latency, release readiness or deployment. Ultimate remains unavailable.

The original 900-second browser window was exceeded during supplemental
lifecycle work. That operational failure is recorded below; it does not get
relabeled as a compliant bounded run.

## Application change and immutable identity

Only the already accepted edge-geometry cache was integrated: application copy
`MultiplayerNativeGeometry.js` and its installation in `isolatedSearchEngine`.
The NativeRestore experiment was not selected. Game rules, full legal candidate
set, Hard ID, 650 ms budget, depths 12/24 and topN 5 were unchanged.

The new emitted bundle has 231571 bytes, 20 internal modules, esbuild 0.25.12,
and SHA256 `de551f909904df5923eea4359801ea8573dbe9d90ff920b7f5066d7a4fe23ef5`.
Build root is `local_artifacts/multiplayer-20261023/hard-application-build-v2`.
The prior v1 bundle and all its frozen reports remain intact. Detailed source
hashes and build/Node commands are in `hard-v2-application-v2-preparation.md`.
Its historical pre-browser status is not silently rewritten by this result.

The source-equivalence/native-semantics check passed 30 contexts (2–6 players,
both shapes, sizes 5/9/15). Factory, actual emitted bundle (8 groups/20 contexts),
original UI session and expanded Worker/session checks also passed. The first
native-semantics attempt failed on implicit-versus-explicit opening metadata;
that original failure and harness correction are preserved in the preparation
document and local evidence. Application code was not adjusted to hide it.

## Original fixed 40 browser requests

Snapshot root: `local_artifacts/multiplayer-20261023/hard-application-browser-v2`.
Identity: `ba167ddb6df7b2cb055b11ff167988fe2c7da8f185bf127817d9555a1deb7c56`.
The original 28 resident and 12 new-Worker requests were each run once. Every
first attempt was retained. The fixed pool was finished by 00:51:44 UTC, within
the original browser allocation; no fixed request was repeated after the later
observer repair. New Worker does not imply a cleared HTTP/browser cache.

| Mode | Requests | p50 ms | p95 ms | Max ms | At or above 1000 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Resident | 28 | 652.8 | 665.7 | 685.5 | 0 |
| New Worker | 12 | 694.2 | 701.6 | 709.2 | 0 |
| Combined | 40 | 655.1 | 700.6 | 709.2 | 0 |

All 40 responses and 172 returned candidates were independently checked against
the native engine. The 24 size-15, 4–6-player requests still included **18 with
zero complete root comparisons**, with only 10 complete comparisons in total.
The unchanged v1 pool had 18/24 and 9 respectively. These separate runs are not
a declared paired benchmark and do not establish an end-to-end speedup or
strength improvement. The inference/rollout throughput limitation remains.

## Supplemental actual controls and independent replay

The first lifecycle observer used `structuredClone` on a Vue Proxy argument to
`GameController.setGameConfig`. It threw before any AI Worker was created. Its
failure record is retained as `lifecycle-observer-first-failure.json` in the
fixed-pool snapshot. Only the observer's parameter snapshot was corrected to a
guarded JSON read. The unchanged application bundle was then frozen in a new
lifecycle-only root, without repeating the fixed 40:

`local_artifacts/multiplayer-20261023/hard-application-lifecycle-v2-r2`

Identity: `1debae36659ab61c8f24e42e7defe6de1506b559092d54e06a820da470dc6058`.

| Recorded page | Requests | Applied | Cancelled | Actual observation |
| --- | ---: | ---: | ---: | --- |
| Four Hard, hexagon size 9 | 72 | 69 | 3 | Same-context reset while pending; pause then resume |
| Same saved match after page reload | 39 | 38 | 1 | Saved geometry/profiles/actions restored; resumed AI applied |
| Human and three Hard, hexagon size 9 | 4 | 3 | 1 | Human move; pending AI cancelled by undo; human replays; three AI replies applied |

The core independent audit replayed 110 applied moves and validated 547
returned candidates across 115 requests. Its status is intentionally
`PASS_RECORDED_APPLICATION_REPLAY_COVERAGE_INCOMPLETE`: these supplemental pages
cover four players, not a repeat of the v1 native 3–6/generic/two-player matrix.
The v2 Node routing coverage and v1 browser coverage remain separately labeled.

The lifecycle auditor then verified 125 controller transitions across three
page lifetimes. All five declared criteria passed:

- Native Human/Hard with a recorded human move and applied Hard response.
- A trusted pending pause, cancellation, trusted resume and later applied reply.
- A trusted pending undo, cancelled old request, native replay of the rewind
  and a later applied reply after a new human move.
- A trusted same-context restart during a pending request, cancellation, native
  replay of the reset and later applied reply.
- A page reload with the same saved settings/actions/profiles, a natively
  replayed restoration and a later applied reply.

Each accepted report has no observer errors and no active observed Worker.
The observer records the `trusted` flag, and the auditor only credits trusted
controls for its control requirements. The final pause triggered by the report
save helper on the first two pages is recorded as untrusted and is not counted
as a trusted pause/resume interaction. Scenario labels are operator annotations,
not substitutes for these recorded conditions.

Real hint/replay controls, pending seat/difficulty changes, and cross-device
interaction checks remain unexecuted in this supplemental round.

## Timing, failed invocation and cleanup

The original host started at 2026-10-23 **00:49:53.843 UTC** (epoch
1792716593843), so its allocation ended at **01:04:53.843 UTC**. After the
observer repair, host PID 20260 started at 00:54:37.995 with its own 900-second
process lifetime. That restarted timer did not authorize extending the original
allocation. The third report was saved at **01:05:53.433 UTC**, 59.590 seconds
after the allocation. The STOP file was written at approximately **01:06:09
UTC**, about 75 seconds late. This was an operator time-control failure.

The final host/session 20260/61611 returned exit 0 after STOP, and the process
inventory confirmed PID 20260 absent. Earlier host PID 80044 also exited 0 and
was absent. Observed AI Workers were terminated before each report was saved.

The core report audit ran at approximately **01:07:02–01:07:07 UTC** with tool
elapsed 4.7684039 seconds, before the instruction to wait for a separate replay
window arrived. The report's creation/write time is 01:07:07 UTC. Training
reported its loader r5 began around 01:07:24.568 UTC, after that replay; these
times are execution diagnostics, not a new timing benchmark. The first lifecycle
auditor invocation omitted its required core-audit argument and failed its
initial argument assertion before reading/replaying data. No application or
auditor code was changed in response.

After an explicit 10-second handoff from training, the complete lifecycle audit
ran at **01:12:15 UTC** and exited 0 in 2.0409925 seconds. The compute window was
immediately returned to training. No further host, model or build was started.

## Reproduction commands and compact evidence

```text
node web/tools/experiments/audit-hard-application-browser-v1.generated.mjs local_artifacts/multiplayer-20261023/hard-application-browser-v2 docs/verification/multiplayer-20261022/hard-application-browser-independent-v2.json docs/verification/multiplayer-20261022/hard-application-bundle-node-v2.json
node web/tools/experiments/audit-hard-application-game-v1.mjs local_artifacts/multiplayer-20261023/hard-application-lifecycle-v2-r2 docs/verification/multiplayer-20261022/hard-application-game-lifecycle-v2-r2.json
node web/tools/experiments/audit-hard-application-lifecycle-v1.mjs local_artifacts/multiplayer-20261023/hard-application-lifecycle-v2-r2 docs/verification/multiplayer-20261022/hard-application-lifecycle-independent-v2-r2.json docs/verification/multiplayer-20261022/hard-application-game-lifecycle-v2-r2.json
```

These commands use exclusive-create outputs; a later audit must choose new
output names and preserve these receipts. Raw reports and frozen source trees
remain local. No commit, push or deployment was performed.

| Report | SHA256 |
| --- | --- |
| `hard-application-browser-independent-v2.json` | `4264dc0fc9fdd405553c1681bdb94c8a9c132038998e33c39fc72fc6f8662394` |
| `hard-application-game-lifecycle-v2-r2.json` | `a0159c3bf903672d62018d63f97f0740f41d39c9db77379cc1f6f674e1d5fc90` |
| `hard-application-lifecycle-independent-v2-r2.json` | `52d330c6dab2689005d3af7a5fc903280c8b6108663a3645b9aab1be54d5908b` |
