# Isolated Hard V2 browser acceptance path

Status: `PREPARED_NOT_BROWSER_TESTED`. JavaScript syntax checks passed and the
local source snapshot was prepared. No server or browser decision has been run.
Actual timing is deferred until the running label job releases its CPU window;
it must not compete with immutable teacher-cell deadlines.

The local preparation is
`local_artifacts/multiplayer-20261023/hard-v2-browser-r1/preparation.json`, identity
`46156bf6db3bd40c4753d494b9a5bef9b8735035f2952096dcffa8acf4c1f380`.
It binds 38 exact resources to the completed Hard V2 arena and independent
native audit. The actual `AIWorker.js` was copied without changing its bytes,
SHA-256 `d27211d121c3e17fdfaa94bf6a52ab1c94a323c0077748a4414f942fc69d961a`.
Production application sources and the frozen Hard algorithm were not edited.

The separate HTTP server binds only to `127.0.0.1`. It serves an explicit URL
whitelist, verifies bytes before serving them, rejects unexpected Host/Origin,
keeps reports under this experiment's identity, and stops after its bounded
lifetime or a local `STOP` marker. Its runtime shim exports the original frozen
`createMediumRuntime`, while its experiment-only loader accepts only
`multiplayer-hard-heuristic-deadline-v2-experiment`. The ordinary AIWorker still
checks the requested model identity and emits its original READY/RESULT messages.
The test shim is not registered in production difficulty controls.

The derived harness preserves the existing fixed pools: 28 resident cases
(three sizes, 3–6 players, existing complex positions and terminal threats),
plus 12 cold-Worker large-board cases. Resident requests are two batches of 24
and 4; cold requests are one batch of 12. Every request asks for five candidates
and records the actual number returned. It checks every returned candidate's
native legality, uniqueness, request/model/position/rule identity, and source
hashes before and after the batch. A three-second request limit and 45-second
batch limit keep incomplete outcomes explicit. Full response timing starts
before Worker creation and ends when the entire result arrives; validation is
timed separately. Cold means a new Worker, not cleared browser/network caches.

Once the coordinator releases the timing window:

```powershell
node web/tools/experiments/hard-v2-browser-server.mjs serve --root local_artifacts/multiplayer-20261023/hard-v2-browser-r1 --port 8784 --lifetime-seconds 900
```

Open `http://127.0.0.1:8784/` in a visible browser and run the two resident
batches and one cold batch. Keep every failure receipt. Do not rerun completed
batches to select faster timing. If source or harness changes are required,
prepare a new experiment directory and preserve this preparation.

The independent post-run auditor expects exactly those three original batch
attempts, rechecks their byte provenance and complete pool coverage, rebuilds
the same fixed native states, applies every candidate in fresh native engines,
and independently computes the timing aggregates:

```powershell
node web/tools/experiments/audit-hard-v2-browser-v1.mjs local_artifacts/multiplayer-20261023/hard-v2-browser-r1 docs/verification/multiplayer-20261022/hard-v2-browser-independent-r1.json
```

No acceptance receipt exists yet. This route measures an isolated candidate in
a real browser Worker; it does not establish a complete interactive game's
behavior, production integration, large-board strength, or a universal
one-second guarantee. In particular, Hard V2's known zero-comparison behavior
on nine 4–6-player size-15 probes must still be reported even if browser timing
passes.
